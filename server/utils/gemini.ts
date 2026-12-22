import { createError } from 'nitro/h3';
import type { ProviderReply, ProviderRequest } from './chat-reply';
import { identityInstructions } from './identity';
import { modelProfiles, researchTokens } from './model';
import { parseReply, replyFormat } from './reply-format';

export const geminiModel = () => process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash';

export async function askGemini(key: string, { record,input, instructions, level, image, timeout, assistant = 'fsls', thinking }: ProviderRequest): Promise<ProviderReply> {
  const model = geminiModel();
  const contents = input.map(({ role, content }, index) => ({
    role: role === 'assistant' ? 'model' : 'user',
    parts: [{ text: content }, ...(image && index === input.length - 1 ? [{ inlineData: { mimeType: 'image/jpeg', data: image } }] : [])],
  }));
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: identityInstructions(assistant, {provider:'gemini', model}) + '\n' + instructions }] }, contents,
      generationConfig: {
        responseMimeType: 'application/json', responseJsonSchema: replyFormat.schema,
        maxOutputTokens: assistant==='fsls' ? modelProfiles[level].tokens : researchTokens[level],
        ...(model === 'gemini-3.8-flash' && { thinkingConfig: { thinkingLevel: thinking ?? (level === 'high' ? 'medium' : 'low') } }),
      },
    }),
    redirect: 'manual', signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    console.error('FSLS AI: Gemini request failed', response.status);
    throw new Error('Gemini request failed');
  }
  const data = await response.json().then(d=>{record?.('gemini',d);return d;}) as {
    promptFeedback?: { blockReason?: string };
    candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const candidate = data.candidates?.[0];
  if (data.promptFeedback?.blockReason || ['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY', 'RECITATION'].includes(candidate?.finishReason ?? '')) {
    return { refusal: 'I can’t help with that request.' };
  }
  if (candidate?.finishReason === 'MAX_TOKENS') throw createError({ statusCode: 502, data: { detail: 'The reply was too long to finish. Try a shorter question or choose a higher level.' } });
  return parseReply(candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('') ?? '');
}
