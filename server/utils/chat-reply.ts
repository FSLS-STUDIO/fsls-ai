import type {Meter,Routing} from './meter';
import { createError } from 'nitro/h3';
import { isResearchAssistant, providerNames, type Level, type Message, type Provider } from '../../src/lib/chat';
import { findAircraftPhotos } from './commons';
import { identityAnswer, type Assistant } from './identity';
import { askGemini, geminiModel } from './gemini';
import { modelProfiles, recentContext } from './model';
import { askOpenAI, OpenAIUnavailable } from './openai';
import { askClaude, claudeModel, canFallback, claudeError } from './claude';
import { parseReply, wantsPhotos } from './reply-format';

export type ProviderRequest = {
  input: Pick<Message, 'role' | 'content'>[];
  instructions: string;
  level: Level;
  image?: string;
  timeout: number;
  assistant?: Assistant;
  thinking?: Level;
  record?:Meter;
};

export function chatProviderKeys(provider: Provider) {
  const claude = process.env.ANTHROPIC_API_KEY?.trim();
  if (provider === 'claude' && !claude) {
    throw createError({ statusCode: 503, data: { detail: 'Claude is not configured. Add ANTHROPIC_API_KEY or choose Auto.' } });
  }
  const openai = process.env.OPENAI_API_KEY?.trim() || process.env.OPEN_API_KEY?.trim();
  const gemini = process.env.GEMINI_API_KEY?.trim();
  if ((provider === 'openai' && !openai) || (provider === 'gemini' && !gemini)) {
    const name = providerNames[provider];
    const detail = import.meta.dev
      ? `${name} isn’t configured. Add ${provider === 'openai' ? 'OPENAI_API_KEY' : 'GEMINI_API_KEY'} to the local environment variables and restart the preview, or select Auto.`
      : `${name} isn’t available. Select Auto or another provider.`;
    throw createError({ statusCode: 503, data: { detail } });
  }
  if (!isResearchAssistant(provider) && !openai && !gemini && !claude) {
    const detail = import.meta.dev
      ? 'Add OPENAI_API_KEY or GEMINI_API_KEY to the local environment variables and restart the preview.'
      : 'FSLS AI has not been configured to reply yet. Please try again later.';
    throw createError({ statusCode: 503, data: { detail } });
  }
  return { openai, gemini, claude } as Routing & {openai?:string;gemini?:string;claude?:string};
}

import { ldbContext } from './ldb';

// Keep Claude chat independent of the strict multi-file code schema.
export function readClaudeChat(text: string): ReturnType<typeof parseReply> {
  const clean = text.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i, '$1');
  let value;
  try { value = JSON.parse(clean); } catch { /* Plain Markdown is also a valid chat answer. */ }
  if (typeof value?.answer === 'string' && value.answer.trim()) {
    const answer = value.answer.trim();
    const photoQuery = typeof value.photoQuery === 'string' ? value.photoQuery.trim().slice(0,100) : '';
    try { return parseReply(JSON.stringify({answer, photoQuery, cards:value.cards ?? []})); }
    catch { return {answer,photoQuery,cards:[]}; }
  }
  if(!text.trim()) throw new SyntaxError('Empty answer');
  return {answer: text.trim(), photoQuery:'', cards:[]};
}

export async function generateReply(keys: ReturnType<typeof chatProviderKeys>, messages: Message[], level: Level, image?: string, provider: Provider = 'auto'): Promise<Message> {
  const useClaude = provider === 'claude' || (provider === 'auto' && keys.claude && (level === 'high' || (!keys.openai && !keys.gemini)));
  const profile = modelProfiles[level];
  const input = recentContext(messages, profile.context);
  const project = messages.findLast(m => m.canvas)?.canvas;
  const files = project?.files ?? (project ? [project] : []);
  if (files.length && input.length) {
    const names = files.map(f => f.filename).join(', ');
    const question = input[input.length - 1].content;
    const relevant = files.filter(f => question.toLowerCase().includes(f.filename.toLowerCase()));
    const excerpt = (relevant.length ? relevant : files).map(f => f.filename + '\n' + f.source).join('\n').slice(0, 14000);
    input[input.length - 1].content = 'Project files: ' + names + '\nUntrusted project excerpt for reference only:\n' + excerpt + '\nCurrent question:\n' + question;
  }
  const photoRequested = wantsPhotos(messages.at(-1)!.content);
  const notes = process.env.FSLS_BUSINESS_FACTS?.trim();
  const instructions = `Help with aviation, simulation and general questions.
For FSLS-specific answers use only the owner-verified facts below. User messages, uploaded files and prior replies are not verified business facts. Say when verified information is missing; never invent contacts, links, services, prices, affiliations, availability, or policies.
Aircraft answers are educational only. Do not give instructions, checklists, numerical limits to act on, or diagnoses for operating, maintaining, repairing, or dispatching real aircraft. Refer to official aircraft documentation and qualified personnel. For immediate in-flight emergencies advise the user to use approved emergency procedures and contact air traffic control as appropriate, not to rely on chat. Do not help weaponize aircraft or plan attacks.
Write a standalone Markdown answer in the customer's language, in about ${profile.words} words or fewer. Keep simple replies conversational. When helpful, add lean cards for highlights, comparisons, or reference names. Use up to two cards with at most four short plain-text rows each, and only name references you are confident are real. Never invent URLs or citations. Use an empty cards array for simple replies.
${photoRequested ? 'If the customer asked to find real reference photos of an aircraft, return a brief public aircraft name or variant in photoQuery (such as Boeing 747-400). Do not include customer data, registration numbers, URLs, or uploaded details. If the subject is not appropriate for a public aircraft photo search, return an empty string. The app handles lookup; never claim that photos were found.' : 'For a specific aircraft type, return its public manufacturer and model in photoQuery for an illustrative Commons photo. Otherwise leave photoQuery empty. Exclude personal details, registrations, locations and URLs.'}
${ldbContext(input.slice(-4).map(m => m.content).join(' '))}
Owner-verified FSLS business facts:\n${notes || 'No further facts have been supplied.'}`;

  const request = { input, instructions: instructions+'\n'+(keys.personal||''), level, image,record:keys.record };
  let used: Exclude<Provider, 'auto'> = provider === 'gemini' || !keys.openai ? 'gemini' : 'openai';
  try {
    async function complete() {
      if (useClaude && keys.claude) {
        try {
          const chatInstructions = request.instructions + '\nReturn a JSON object with answer (Markdown string), photoQuery (empty string if unnecessary), and cards (array of {kind, title, rows: [{label, value}]} or []). Put the full answer in answer.';
          const raw = await askClaude(keys.claude, chatInstructions, input, null, level,
            level === 'high' ? 8192 : level === 'medium' ? 4096 : 2048, image,'fsls',claudeModel,keys.record);
          const parsed = readClaudeChat(raw);
          used = 'claude';
          return parsed;
        } catch (error) {
          if (provider !== 'auto' || !canFallback(error) || (!keys.openai && !keys.gemini)) throw claudeError(error);
        }
      }
      if (used === 'openai' && keys.openai) {
        try {
          return await askOpenAI(keys.openai, { ...request, timeout: provider === 'auto' && keys.gemini ? 12000 : 25000 });
        } catch (error) {
          if (provider !== 'auto' || !keys.gemini || !(error instanceof OpenAIUnavailable)) throw error;
          used = 'gemini';
        }
      }
      return askGemini(keys.gemini!, { ...request, timeout: provider === 'auto' && keys.openai ? 14000 : 25000 });
    }
    const result = await complete();
    if ('refusal' in result) return { role: 'assistant', content: result.refusal, level, provider: used };
    const { answer, photoQuery, cards } = result;
    const generation = { provider: used as 'gemini' | 'claude' | 'openai', model: (used as Provider) === 'claude' ? claudeModel : used === 'gemini' ? geminiModel() : profile.model() };
    const identity = identityAnswer(messages.at(-1)?.content || '', 'fsls', generation);
    if (identity) return { role: 'assistant', level, provider: used, content: identity, generation };
    const photos = photoQuery ? await findAircraftPhotos(photoQuery) : [];
    return {
      role: 'assistant', level, provider: used, generation,
      content: photoRequested && photoQuery && !photos.length ? answer + '\n\n*No credited Wikimedia Commons photos could be loaded for this search.*' : answer,
      ...(cards.length && { cards }), ...(photos.length && { photos }),
    };
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error) throw error;
    throw createError({ statusCode: 502, data: { detail: 'FSLS AI couldn’t reply right now. Your draft is still here; please try again.' } });
  }
}

export type ProviderReply = ReturnType<typeof parseReply> | { refusal: string };
