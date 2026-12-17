import type { Level, Mode } from '../../src/lib/chat';
import { wantsPhotos } from './reply-format';

export function chooseLevel(mode: Mode, text: string, hasImage: boolean): Level {
  if (mode !== 'auto') return mode;
  const detailed = /\b(?:in depth|in detail|comprehensive|thoroughly|detailed|trade-offs?)\b/i.test(text);
  const analysis = /\b(?:compare|analy[sz]e|critique|evaluate|reasoning|strategy)\b/i.test(text);
  if (text.length > 900 || (detailed && analysis)) return 'high';
  if (hasImage || wantsPhotos(text) || analysis || detailed || text.length > 140) return 'medium';
  return 'low';
}

export const modelProfiles = {
  low: { model: () => process.env.OPENAI_MODEL_LOW?.trim() || 'gpt-6-luna', context: 15, tokens: 850, effort: 'none', words: 130 },
  medium: { model: () => process.env.OPENAI_MODEL_MEDIUM?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-6.2-sol', context: 31, tokens: 1550, effort: 'low', words: 260 },
  high: { model: () => process.env.OPENAI_MODEL_HIGH?.trim() || 'gpt-6.3-astra', context: 49, tokens: 4000, effort: 'low', words: 450 },
};

export function recentContext(messages: { role: 'user' | 'assistant'; content: string }[], limit: number) {
  const result = [];
  let remaining = 48000;
  for (const message of messages.slice(-limit).reverse()) {
    const content = message.content || '[Image attached]';
    if (content.length > remaining) break;
    result.unshift({ role: message.role, content });
    remaining -= content.length;
  }
  if (result[0]?.role === 'assistant') result.shift();
  return result;
}
