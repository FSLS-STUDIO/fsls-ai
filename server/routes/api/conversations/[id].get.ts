import { defineHandler } from 'nitro';
import { createError, getRouterParam } from 'nitro/h3';
import { z } from 'zod';
import { sql } from '../../../utils/db';

export default defineHandler(async (event) => {
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
  const [conversation] = await sql`SELECT id, title, messages, updated_at AS "updatedAt" FROM public.fsls_conversations WHERE id = ${id.data} AND owner_id = ${event.context.userId}`;
  if (!conversation) throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
  return conversation;
});
