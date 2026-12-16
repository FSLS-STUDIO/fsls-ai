import type { Level, Mode } from '../../src/lib/chat';

export function chooseLevel(mode: Mode, text: string, hasImage: boolean): Level {
  if (mode !== 'auto') return mode;
  const detailed = /\b(?:in depth|in detail|comprehensive|thoroughly|detailed|trade-offs?)\b/i.test(text);
  const analysis = /\b(?:compare|analy[sz]e|critique|evaluate|reasoning|strategy)\b/i.test(text);
  if (text.length > 900 || (detailed && analysis)) return 'high';
  if (hasImage || analysis || detailed || text.length > 140) return 'medium';
  return 'low';
}

export const modelProfiles = {
  low: { model: () => process.env.OPENAI_MODEL_LOW?.trim() || 'gpt-4.1-nano', context: 5, tokens: 400 },
  medium: { model: () => process.env.OPENAI_MODEL_MEDIUM?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini', context: 9, tokens: 700 },
  high: { model: () => process.env.OPENAI_MODEL_HIGH?.trim() || 'gpt-4.1', context: 15, tokens: 1100 },
};
