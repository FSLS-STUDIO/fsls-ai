import { defineHandler } from 'nitro';
import { assertBodySize, createError, getRouterParam, readValidatedBody } from 'nitro/h3';
import { z } from 'zod';
import { sql } from '../../../utils/db';

const rename = z.object({ title: z.string().trim().min(1).max(80) });

export default defineHandler(async (event) => {
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'));
  if (!id.success) throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
  assertBodySize(event, 1500);
  const { title } = await readValidatedBody(event, (body) => rename.parse(body));
  const [saved] = await sql`UPDATE public.fsls_conversations SET title = ${title}, title_state='manual' WHERE id = ${id.data} AND owner_id = ${event.context.userId} RETURNING id, title, updated_at AS "updatedAt"`;
  if (!saved) throw createError({ statusCode: 404, statusMessage: 'Conversation not found' });
  return saved;
});
