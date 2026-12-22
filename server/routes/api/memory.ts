import { defineHandler } from 'nitro';
import { assertBodySize, createError, readBody } from 'nitro/h3';
import { z } from 'zod';
import { sql } from '../../utils/db';
import { listMemories } from '../../utils/personal';
import { safeMemory } from '../../utils/personal-rules';

const change=z.discriminatedUnion('action',[
  z.object({action:z.literal('edit'),key:z.string().max(250),value:z.string().trim().refine(safeMemory)}).strict(),
  z.object({action:z.literal('delete'),key:z.string().max(250)}).strict(),
  z.object({action:z.literal('clear')}).strict(),
]);
export default defineHandler(async event=>{
  const owner=event.context.userId as string;
  if(event.method==='GET')return listMemories(owner);
  if(event.method!=='POST')throw createError({statusCode:405});
  assertBodySize(event,3000);
  const parsed=change.safeParse(await readBody(event));
  if(!parsed.success)throw createError({statusCode:400,statusMessage:'Use a short memory without private or sensitive details'});
  const data=parsed.data;
  if(data.action==='clear') await sql`DELETE FROM fsls2.memories WHERE owner_id=${owner}`;
  else if(data.action==='delete')await sql`DELETE FROM fsls2.memories WHERE owner_id=${owner} AND key=${data.key}`;
  else {
    const rows=await sql`UPDATE fsls2.memories SET value=${data.value},source=NULL,updated_at=now() WHERE owner_id=${owner} AND key=${data.key} RETURNING key`;
    if(!rows.length)throw createError({statusCode:404,statusMessage:'Memory no longer exists'});
  }
  return listMemories(owner);
});
