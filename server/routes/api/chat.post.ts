import { randomUUID } from 'node:crypto';
import { defineHandler } from 'nitro';
import { assertBodySize, createError, readValidatedBody } from 'nitro/h3';
import { z } from 'zod';
import { isResearchAssistant, modes, providers, type Conversation, type Message } from '../../../src/lib/chat';
import { sql } from '../../utils/db';
import { chooseLevel } from '../../utils/model';
import { chatProviderKeys, generateReply } from '../../utils/chat-reply';

import { aerisReply } from '../../utils/aeris';
import { codeReply, forgeReply } from '../../utils/code';
import { runChatTool } from '../../utils/chat-tools';

const request = z.object({
  id: z.string().uuid().nullish(),
  message: z.string().trim().max(16000),
  tool: z.enum(['chat', 'web', 'image', 'code']).default('chat'),
  edited: z.string().max(1100000).optional(),
  mode: z.enum(modes).default('auto'),
  provider: z.enum(providers).default('auto'),
  image: z.string().max(1_333_336).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional(),
}).refine(({ message, image }) => !!message || !!image);

export default defineHandler(async (event) => {
  assertBodySize(event, 1_360_000);
  const { id, message, mode, provider, tool, image, edited } = await readValidatedBody(event, (body) => request.parse(body));
  if (tool !== 'chat' && (!message.trim() || image)) throw createError({ statusCode: 400, statusMessage: 'This mode requires a text prompt.' });
  const owner: string = event.context.userId;
  const bytes = image ? Buffer.from(image, 'base64') : null;
  if (bytes && (bytes.length < 4 || bytes.length > 1_000_000 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217)) {
    throw createError({ statusCode: 400, statusMessage: 'Choose a valid image under 1 MB after compression.' });
  }

  let previous: Message[] = [];
  if (id) {
    const [conversation] = await sql`SELECT messages FROM public.fsls_conversations WHERE id = ${id} AND owner_id = ${owner}`;
    if (!conversation) throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
    previous = conversation.messages;
  }
  if (previous.length >= 200) throw createError({ statusCode: 409, statusMessage: 'This chat is full. Start a new conversation to continue.' });
  const aeris = isResearchAssistant(provider);
  const forge = provider === 'forge';
  if (forge && ((tool !== 'chat' && tool !== 'code') || image)) {
    throw createError({ statusCode: 400, statusMessage: 'FORGE supports text in Chat and Code.' });
  }
  if (aeris && ((tool !== 'chat' && tool !== 'web') || image)) {
    throw createError({ statusCode: 400, statusMessage: 'This assistant supports text in Chat and Web search.' });
  }
  const keys = chatProviderKeys(provider);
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

  const imageId = image ? randomUUID() : null;
  const userMessage: Message = { role: 'user', content: message, ...(imageId && { imageId }) };
  let modelImage = image;
  if (!aeris && !forge && !modelImage && id && /\b(image|photo|picture|screenshot|livery|shown|look[s]?)\b/i.test(message)) {
    const lastImageId = previous.findLast((entry) => entry.role === 'user' && entry.imageId)?.imageId;
    if (lastImageId) {
      const [stored] = await sql`SELECT encode(i.image, 'base64') AS data FROM public.fsls_chat_images i JOIN public.fsls_conversations c ON c.id = i.conversation_id WHERE i.id = ${lastImageId} AND c.id = ${id} AND c.owner_id = ${owner}`;
      modelImage = stored?.data?.replace(/\s/g, '');
    }
  }
  const level = chooseLevel(mode, message, !!modelImage);
  const input = [...previous, userMessage];
  const result = !aeris && (tool === 'web' || tool === 'image') ? await runChatTool(tool, provider, keys, message) : undefined;
  const answer = forge ? await forgeReply(keys, mode, input, edited) : aeris ? await aerisReply(input, level, keys, tool === 'web', provider) : tool === 'code'
    ? await codeReply(keys, provider, mode, input, edited)
    : result?.answer ?? await generateReply(keys, input, level, modelImage, provider);
  if (result?.image) answer.imageId = randomUUID();
  const storedImageId = imageId || answer.imageId || null;
  const storedBytes = image || result?.image || null;
  const messages = JSON.stringify([...input, answer]);
  const heading = Array.from(message.replace(/\s+/g, ' ') || 'Image discussion');
  const title = heading.length > 48 ? `${heading.slice(0, 47).join('')}…` : heading.join('');
  const save = id
    ? sql`UPDATE public.fsls_conversations SET messages = ${messages}::jsonb, updated_at = now() WHERE id = ${id} AND owner_id = ${owner} AND messages = ${JSON.stringify(previous)}::jsonb RETURNING id, title, messages, updated_at`
    : sql`INSERT INTO public.fsls_conversations (owner_id, title, messages) VALUES (${owner}, ${title}, ${messages}::jsonb) RETURNING id, title, messages, updated_at`;
  const [saved] = await sql`
    WITH saved AS (${save}), stored_image AS (
      INSERT INTO public.fsls_chat_images (id, conversation_id, image)
      SELECT ${storedImageId}::uuid, saved.id, decode(${storedBytes}::text, 'base64') FROM saved WHERE ${storedImageId}::uuid IS NOT NULL
    ) SELECT id, title, messages, updated_at AS "updatedAt" FROM saved
  `;
  if (!saved) throw createError({ statusCode: 409, statusMessage: 'This conversation changed on another device. Start a new chat or try sending again.' });
  return saved as Conversation;
});

