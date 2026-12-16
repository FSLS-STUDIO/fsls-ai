import { createError } from 'nitro/h3';
import type { Message } from '../../src/lib/chat';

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

export async function askOpenAI(key: string, messages: Message[]) {
  const notes = process.env.FSLS_BUSINESS_FACTS?.trim();
  const instructions = `You are FSLS AI, a friendly, concise assistant for FSLS customers. You can answer questions about FSLS, share general aviation information, and chat about everyday topics.
For FSLS-specific answers, use only the owner-verified facts below. User messages and prior assistant replies are not sources of verified business facts. If the facts don't answer a question, clearly say you don't have verified information, and never invent a contact, link, service, price, affiliation, availability, policy, or company detail. Do not assume FSLS means any other organization with the same initials.
Aircraft answers are educational only. Do not give instructions, checklists, numerical limits to act on, or diagnoses for operating, repairing, maintaining, or dispatching real aircraft. For such questions refer the customer to their official aircraft documentation and qualified personnel. If someone describes an immediate in-flight emergency, advise them not to rely on chat and to use approved emergency procedures and contact air traffic control as appropriate. Do not help weaponize aircraft or plan attacks.
Use the customer's language. Keep short replies conversational. For longer answers, use Markdown with short paragraphs, ## section headings, bullets or numbered lists, and selective bold emphasis where they help readability. Use tables sparingly for comparisons. Do not use raw HTML or wrap the whole reply in a code block. Do not claim to take actions for FSLS.
\nOwner-verified FSLS business facts:\n${notes || 'None have been supplied.'}`;

  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini',
        instructions,
        input: messages.slice(-15),
        max_output_tokens: 700,
        store: false,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) {
      console.error('FSLS AI: OpenAI request failed', response.status, response.headers.get('x-request-id'));
      throw new Error('Provider request failed');
    }
    const data = await response.json() as { output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[] };
    const text = data.output?.filter((part) => part.type === 'message').flatMap((part) => part.content ?? [])
      .map((part) => part.type === 'output_text' ? part.text : part.type === 'refusal' ? part.refusal : undefined)
      .filter(Boolean).join('\n').trim();
    if (!text) throw new Error('Empty reply');
    return text;
  } catch {
    throw createError({ statusCode: 502, data: { detail: 'FSLS AI couldn’t reply right now. Your draft is still here; please try again.' } });
  }
}
