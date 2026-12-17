import { test, expect } from '@playwright/test';
import { generateReply } from '../server/utils/chat-reply';

const keys = { openai: 'test-openai-key', gemini: 'test-gemini-key' };
const messages = [{ role: 'user' as const, content: 'Explain this aircraft image.' }];
const structured = JSON.stringify({ answer: '## Aircraft overview', photoQuery: '', cards: [{ kind: 'highlights', title: 'Aircraft', rows: [{ label: 'Wing', value: 'High-mounted' }] }] });

for (const scenario of ['available', 'rate-limited', 'refusal'] as const) {
  test(`routes a chat when OpenAI is ${scenario}`, async () => {
    const original = globalThis.fetch;
    const hosts: string[] = [];
    globalThis.fetch = async (input, init) => {
      const host = new URL(String(input)).hostname;
      hosts.push(host);
      if (host === 'api.openai.com') {
        if (scenario === 'rate-limited') return new Response(null, { status: 429 });
        const content = scenario === 'refusal' ? { type: 'refusal', refusal: 'I can’t help with that request.' } : { type: 'output_text', text: structured };
        return Response.json({ output: [{ type: 'message', content: [content] }] });
      }
      expect(host).toBe('generativelanguage.googleapis.com');
      expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(keys.gemini);
      const body = JSON.parse(String(init?.body));
      expect(body.systemInstruction.parts[0].text).toContain('Flight Simulation Live Intelligence Studio');
      expect(body.contents[0].parts).toContainEqual({ inlineData: { mimeType: 'image/jpeg', data: 'test-image' } });
      return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: structured }] } }] });
    };
    try {
      const reply = await generateReply(keys, messages, 'medium', 'test-image');
      expect(hosts).toEqual(scenario === 'rate-limited' ? ['api.openai.com', 'generativelanguage.googleapis.com'] : ['api.openai.com']);
      if (scenario === 'refusal') {
        expect(reply.content).toBe('I can’t help with that request.');
      } else {
        expect(reply).toMatchObject({ role: 'assistant', level: 'medium', content: '## Aircraft overview', cards: [{ title: 'Aircraft' }] });
      }
    } finally {
      globalThis.fetch = original;
    }
  });
}
