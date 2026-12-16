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
  low: { model: () => process.env.OPENAI_MODEL_LOW?.trim() || 'gpt-6-luna', context: 5, tokens: 850, effort: 'none', words: 130 },
  medium: { model: () => process.env.OPENAI_MODEL_MEDIUM?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-6.2-sol', context: 9, tokens: 1550, effort: 'low', words: 260 },
  high: { model: () => process.env.OPENAI_MODEL_HIGH?.trim() || 'gpt-6.3-astra', context: 15, tokens: 2750, effort: 'low', words: 450 },
};
