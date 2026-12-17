import { defineHandler } from 'nitro';
import { createError, getRouterParam } from 'nitro/h3';
import { z } from 'zod';
import { sql } from '../../../utils/db';

export default defineHandler(async (event) => {
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 404, statusMessage: 'Image not found' });
  const [image] = await sql`SELECT encode(i.image, 'base64') AS data FROM public.fsls_chat_images i JOIN public.fsls_conversations c ON c.id = i.conversation_id WHERE i.id = ${id.data} AND c.owner_id = ${event.context.userId}`;
  if (!image) throw createError({ statusCode: 404, statusMessage: 'Image not found' });
  return new Response(new Uint8Array(Buffer.from(image.data, 'base64')), { headers: { 'content-type': image.data.startsWith('iVBORw0KGgo') ? 'image/png' : 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });
});
