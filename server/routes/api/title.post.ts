import { defineHandler } from 'nitro';
import { assertBodySize, createError, readBody } from 'nitro/h3';
import { z } from 'zod';
import { sql } from '../../utils/db';
import { titleFor } from '../../utils/personal-rules';

export default defineHandler(async event=>{
  assertBodySize(event,300);
  const parsed=z.object({id:z.string().uuid()}).safeParse(await readBody(event));
  if(!parsed.success)throw createError({statusCode:400});
  const {id}=parsed.data;
  const owner=event.context.userId;
  const greeting='^(hi|hello|hey|thanks|thank you|ok|okay|yes|no)?[.! ]*$';
  const [row]=await sql`SELECT m->>'content' question,c.messages->(i::int)->>'content' answer
    FROM public.fsls_conversations c CROSS JOIN LATERAL jsonb_array_elements(c.messages) WITH ORDINALITY turns(m,i)
    WHERE owner_id=${owner} AND id=${id} AND title_state='pending' AND m->>'role'='user'
      AND (m ? 'imageId' OR trim(coalesce(m->>'content','')) !~* ${greeting})
    ORDER BY i LIMIT 1`;
  if(!row)return {updated:false};
  const [saved]=await sql`UPDATE public.fsls_conversations SET title=${titleFor(row.question||'',row.answer||'')},title_state='auto'
    WHERE owner_id=${owner} AND id=${id} AND title_state='pending' RETURNING title`;
  return {updated:!!saved,title:saved?.title};
});
