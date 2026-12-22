import { createError } from 'nitro/h3';
import type { ProviderReply, ProviderRequest } from './chat-reply';
import { identityInstructions } from './identity';
import { modelProfiles, researchTokens } from './model';
import { parseReply, replyFormat } from './reply-format';

export class OpenAIUnavailable extends Error {}

export async function askOpenAI(key: string, { record,input, instructions, level, image, timeout, assistant = 'fsls' }: ProviderRequest): Promise<ProviderReply> {
  const profile = modelProfiles[level];
  const model = profile.model();
  const visionInput = image ? [...input.slice(0, -1), { role: 'user', content: [
    { type: 'input_text', text: input.at(-1)!.content },
    { type: 'input_image', image_url: `data:image/jpeg;base64,${image}`, detail: level === 'low' ? 'low' : level === 'high' ? 'high' : 'auto' },
  ] }] : input;
  let response: Response;
  try {
    response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model, instructions: identityInstructions(assistant, {provider:'openai', model}) + '\n' + instructions, input: visionInput, text: { format: replyFormat },
        ...(model.startsWith('gpt-6') && { reasoning: { effort: assistant!=='fsls' && level==='high' ? 'medium' : profile.effort } }),
        max_output_tokens: assistant==='fsls' ? profile.tokens : researchTokens[level], store: false,
      }),
      redirect: 'manual', signal: AbortSignal.timeout(timeout),
    });
  } catch {
    console.warn('FSLS AI: OpenAI connection failed or timed out');
    throw new OpenAIUnavailable();
  }
  if (!response.ok) {
    console.error('FSLS AI: OpenAI request failed', response.status, response.headers.get('x-request-id'));
    if (response.status >= 500 || [401, 403, 404, 408, 429].includes(response.status)) throw new OpenAIUnavailable();
    throw new Error('OpenAI request was rejected');
  }
  const data = await response.json().then(d=>{record?.('openai',d);return d;}).catch(() => { throw new OpenAIUnavailable(); }) as {
    status?: string;
    incomplete_details?: { reason?: string };
    output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[];
  };
  const content = data?.output?.filter((part) => part.type === 'message').flatMap((part) => part.content ?? []) ?? [];
  const refusal = content.find((part) => part.type === 'refusal');
  if (refusal || data?.incomplete_details?.reason === 'content_filter') {
    return { refusal: refusal?.refusal?.trim() || 'I can’t help with that request.' };
  }
  if (data?.status === 'incomplete') throw createError({ statusCode: 502, data: { detail: 'The reply was too long to finish. Try a shorter question or choose a higher level.' } });
  try {
    return parseReply(content.filter((part) => part.type === 'output_text').map((part) => part.text).join(''));
  } catch {
    throw new OpenAIUnavailable();
  }
}
