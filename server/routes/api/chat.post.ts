import { defineHandler } from 'nitro';
import { assertBodySize, createError, readValidatedBody } from 'nitro/h3';
import { z } from 'zod';
import type { Conversation, Message } from '../../../src/lib/chat';
import { sql } from '../../utils/db';
import { askOpenAI, openAIKey } from '../../utils/openai';

const request = z.object({ id: z.string().uuid().nullish(), message: z.string().trim().min(1).max(4000) });

export default defineHandler(async (event) => {
  assertBodySize(event, 25000);
  const { id, message } = await readValidatedBody(event, (body) => request.parse(body));
  const owner: string = event.context.userId;
  let previous: Message[] = [];
  if (id) {
    const [conversation] = await sql`SELECT messages FROM public.fsls_conversations WHERE id = ${id} AND owner_id = ${owner}`;
    if (!conversation) throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
    previous = conversation.messages;
  }
  if (previous.length >= 200) throw createError({ statusCode: 409, statusMessage: 'This chat is full. Start a new conversation to continue.' });
  const key = openAIKey();
  const day = new Date().toISOString().slice(0, 10);
  const allowance = await sql`
    INSERT INTO public.fsls_chat_usage AS usage (owner_id, usage_day, requests, last_request)
    VALUES (${owner}, ${day}, 1, now())
    ON CONFLICT (owner_id) DO UPDATE SET
      usage_day = EXCLUDED.usage_day,
      requests = CASE WHEN usage.usage_day = EXCLUDED.usage_day THEN usage.requests + 1 ELSE 1 END,
      last_request = EXCLUDED.last_request
    WHERE usage.last_request <= now() - interval '2 seconds'
      AND (usage.usage_day <> EXCLUDED.usage_day OR usage.requests < 40)
    RETURNING requests
  `;
  if (!allowance.length) throw createError({ statusCode: 429, statusMessage: 'Please pause between messages. If you have reached the daily limit, try again tomorrow (UTC).' });

  const input: Message[] = [...previous, { role: 'user', content: message }];
  const answer = await askOpenAI(key, input);
  const messages = JSON.stringify([...input, { role: 'assistant', content: answer }]);
  if (id) {
    const [saved] = await sql`
      UPDATE public.fsls_conversations SET messages = ${messages}::jsonb, updated_at = now()
      WHERE id = ${id} AND owner_id = ${owner} AND messages = ${JSON.stringify(previous)}::jsonb
      RETURNING id, title, messages, updated_at AS "updatedAt"
    `;
    if (!saved) throw createError({ statusCode: 409, statusMessage: 'This conversation changed on another device. Reopen it before sending again.' });
    return saved as Conversation;
  }

  const heading = message.replace(/\s+/g, ' ');
  const characters = Array.from(heading);
  const title = characters.length > 48 ? `${characters.slice(0, 47).join('')}…` : heading;
  const [saved] = await sql`
    INSERT INTO public.fsls_conversations (owner_id, title, messages) VALUES (${owner}, ${title}, ${messages}::jsonb)
    RETURNING id, title, messages, updated_at AS "updatedAt"
  `;
  return saved as Conversation;
});
