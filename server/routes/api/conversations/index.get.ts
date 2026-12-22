import { defineHandler } from 'nitro';
import { createError,getQuery } from 'nitro/h3';
import {z} from 'zod';
import { sql } from '../../../utils/db';

export default defineHandler(async event=>{
  const parsed=z.object({q:z.string().trim().max(120).optional(),offset:z.coerce.number().int().min(0).max(100000).default(0)}).safeParse(getQuery(event));
  if(!parsed.success)throw createError({statusCode:400});
  const {q,offset}=parsed.data;
  return sql`SELECT id,title,updated_at AS "updatedAt" FROM public.fsls_conversations
    WHERE owner_id=${event.context.userId} AND (${!q} OR strpos(lower(title),lower(${q||''}))>0)
    ORDER BY updated_at DESC,id DESC LIMIT 50 OFFSET ${offset}`;
});
