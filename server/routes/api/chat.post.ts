import { randomUUID } from 'node:crypto';
import { defineHandler } from 'nitro';
import { assertBodySize, createError, readValidatedBody } from 'nitro/h3';
import { z } from 'zod';
import { isResearchAssistant, modes, providers, type Conversation, type Message } from '../../../src/lib/chat';
import { sql } from '../../utils/db';
import {account,founder} from '../../utils/platform';
import {meter} from '../../utils/meter';
import {prepare} from '../../utils/dispatch';

const request = z.object({
  deep:z.boolean().default(false),
  requestId:z.string().uuid().optional(),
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
  const { requestId, deep, id, message, mode, provider, tool, image, edited } = await readValidatedBody(event, (body) => request.parse(body));
  if (tool !== 'chat' && (!message.trim() || image)) throw createError({ statusCode: 400, statusMessage: 'This mode requires a text prompt.' });
  const owner = event.context.userId as string;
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
  const input = [...previous,userMessage];
  const aid=aeris||forge?provider:'auto';
  const profile=await account(event.context.verifiedUser as import('../../utils/platform').User,aid);
  const rid=requestId||randomUUID();
  const {record,totals}=meter();
  const job=prepare({provider,mode,tool,deep,edited,image:modelImage},input,profile,record);
  const [hold]=await sql`select fsls2.reserve(${owner},${founder(owner)},${rid},${aid},${JSON.stringify(job.units)}::jsonb,${profile.version}) decision`;
  if(hold.decision!=='ok')throw createError({statusCode:429,statusMessage:'Request unavailable',data:{detail:hold.decision}});
  const start=Date.now();
  function finish(state:string){
    const measured=totals.measured?{input:totals.input,output:totals.output}:{};
    return sql`update fsls2.events set state=${state}, latency=${Date.now()-start},provider=${[...totals.providers].join(',')||null},units=units||${JSON.stringify(measured)}::jsonb where uid=${owner} and rid=${rid} and state='held'`;
  }
  try{
  const result=await job.run();
  const answer=result.answer;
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
    ), charged AS (update fsls2.events set state='ok',latency=${Date.now()-start},provider=${[...totals.providers].join(',')||answer.generation?.provider||null},units=units||${JSON.stringify(totals.measured?{input:totals.input,output:totals.output}:{})}::jsonb where uid=${owner} and rid=${rid} and state='held' and exists(select 1 from saved)) SELECT id, title, messages, updated_at AS "updatedAt" FROM saved
  `;
  if (!saved) throw createError({ statusCode: 409, statusMessage: 'This conversation changed on another device. Start a new chat or try sending again.' });
  return saved as Conversation;
  }catch(error){await finish('failed');throw error;}
});

