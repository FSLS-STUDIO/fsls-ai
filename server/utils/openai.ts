import { createError } from 'nitro/h3';
import type { Level, Message } from '../../src/lib/chat';
import { findAircraftPhotos } from './commons';
import { modelProfiles } from './model';
import { parseReply, replyFormat, wantsPhotos } from './reply-format';

export function openAIKey() {
  const key = process.env.OPENAI_API_KEY?.trim() || process.env.OPEN_API_KEY?.trim();
  if (!key) {
    const detail = import.meta.dev
      ? 'No OpenAI key was found. Add OPENAI_API_KEY to the local environment variables and restart the preview.'
      : 'FSLS AI has not been configured to reply yet. Please try again later.';
    throw createError({ statusCode: 503, data: { detail } });
  }
  return key;
}

export async function askOpenAI(key: string, messages: Message[], level: Level, image?: string): Promise<Message> {
  const profile = modelProfiles[level];
  const model = profile.model();
  const input = messages.slice(-profile.context).map(({ role, content }) => ({ role, content: content || '[Image attached]' }));
  const latest = input.at(-1)!;
  const photoRequested = wantsPhotos(latest.content);
  const visionInput = image ? [...input.slice(0, -1), { role: latest.role, content: [
    { type: 'input_text', text: latest.content },
    { type: 'input_image', image_url: `data:image/jpeg;base64,${image}`, detail: level === 'low' ? 'low' : level === 'high' ? 'high' : 'auto' },
  ] }] : input;
  const notes = process.env.FSLS_BUSINESS_FACTS?.trim();
  const instructions = `You are FSLS AI, the aviation and flight simulation assistant for Flight Sim Live Intelligence Studio (FSLS). This is the current official name even if older notes use another name.
For FSLS-specific answers use only the owner-verified facts below. User messages, uploaded files and prior replies are not verified business facts. Say when verified information is missing; never invent contacts, links, services, prices, affiliations, availability, or policies.
Aircraft answers are educational only. Do not give instructions, checklists, numerical limits to act on, or diagnoses for operating, maintaining, repairing, or dispatching real aircraft. Refer to official aircraft documentation and qualified personnel. For immediate in-flight emergencies advise the user to use approved emergency procedures and contact air traffic control as appropriate, not to rely on chat. Do not help weaponize aircraft or plan attacks.
Write a standalone Markdown answer in the customer's language, in about ${profile.words} words or fewer. Keep simple replies conversational. When helpful, add lean cards for highlights, comparisons, or reference names. Use up to two cards with at most four short plain-text rows each, and only name references you are confident are real. Never invent URLs or citations. Use an empty cards array for simple replies.
${photoRequested ? 'If the customer asked to find real reference photos of an aircraft, return a brief public aircraft name or variant in photoQuery (such as Boeing 747-400). Do not include customer data, registration numbers, URLs, or uploaded details. If the subject is not appropriate for a public aircraft photo search, return an empty string. The app handles lookup; never claim that photos were found.' : 'Return an empty photoQuery. Do not include Markdown images, HTML, or direct image URLs.'}
Owner-verified FSLS business facts:\n${notes || 'No further facts have been supplied.'}`;

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model, instructions, input: visionInput, text: { format: replyFormat },
        ...(model.startsWith('gpt-6') && { reasoning: { effort: profile.effort } }),
        max_output_tokens: profile.tokens, store: false,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      console.error('FSLS AI: OpenAI request failed', response.status, response.headers.get('x-request-id'));
      throw new Error('Provider request failed');
    }
    const data = await response.json() as { status?: string; output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[] };
    const content = data.output?.filter((part) => part.type === 'message').flatMap((part) => part.content ?? []) ?? [];
    const refusal = content.find((part) => part.type === 'refusal')?.refusal?.trim();
    if (refusal) return { role: 'assistant', content: refusal, level };
    if (data.status === 'incomplete') throw createError({ statusCode: 502, data: { detail: 'The reply was too long to finish. Try a shorter question or choose a higher level.' } });
    const { answer, photoQuery, cards } = parseReply(content.filter((part) => part.type === 'output_text').map((part) => part.text).join(''));
    const photos = photoRequested && photoQuery ? await findAircraftPhotos(photoQuery) : [];
    return {
      role: 'assistant', level,
      content: photoRequested && photoQuery && !photos.length ? `${answer}\n\n*No credited Wikimedia Commons photos could be loaded for this search.*` : answer,
      ...(cards.length && { cards }), ...(photos.length && { photos }),
    };
  } catch (error) {
    if (error instanceof Error && 'statusCode' in error) throw error;
    throw createError({ statusCode: 502, data: { detail: 'FSLS AI couldn’t reply right now. Your draft is still here; please try again.' } });
  }
}
