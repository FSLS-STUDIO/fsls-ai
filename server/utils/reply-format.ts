import { z } from 'zod';
import type { RichCard } from '../../src/lib/chat';

export const replyFormat = {
  type: 'json_schema', name: 'fsls_reply', strict: true,
  schema: {
    type: 'object', additionalProperties: false, required: ['answer', 'photoQuery', 'cards'],
    properties: {
      answer: { type: 'string' }, photoQuery: { type: 'string' },
      cards: { type: 'array', items: {
        type: 'object', additionalProperties: false, required: ['kind', 'title', 'rows'],
        properties: {
          kind: { type: 'string', enum: ['highlights', 'comparison', 'references'] },
          title: { type: 'string' },
          rows: { type: 'array', items: {
            type: 'object', additionalProperties: false, required: ['label', 'value'],
            properties: { label: { type: 'string' }, value: { type: 'string' } },
          } },
        },
      } },
    },
  },
};

const reply = z.object({
  answer: z.string().trim().min(1),
  photoQuery: z.string(),
  cards: z.array(z.object({ kind: z.enum(['highlights', 'comparison', 'references']), title: z.string(), rows: z.array(z.object({ label: z.string(), value: z.string() })) })),
});

export function parseReply(text: string): { answer: string; photoQuery: string; cards: RichCard[] } {
  const result = reply.parse(JSON.parse(text));
  return {
    answer: result.answer,
    photoQuery: result.photoQuery.trim(),
    cards: result.cards.slice(0, 2).map(({ kind, title, rows }) => ({
      kind, title: title.trim().slice(0, 90),
      rows: rows.slice(0, 5).map(({ label, value }) => ({ label: label.trim().slice(0, 60), value: value.trim().slice(0, 260) })).filter(({ label, value }) => !!label && !!value),
    })).filter(({ title, rows }) => !!title && rows.length > 0),
  };
}

export function wantsPhotos(text: string) {
  if (/^\s*(?:reference )?(?:photos?|photographs?|pictures?|images?|gallery) of\b/i.test(text)) return true;
  return /\b(?:photos?|photographs?|pictures?|images?|gallery)\b/i.test(text)
    && /\b(?:show|find|pull|look up|fetch|include|see|reference|links? to|provide|need|give|share|browse|search)\b/i.test(text);
}
