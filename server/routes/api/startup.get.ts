import {defineHandler} from 'nitro';
import {sql} from '../../utils/db';
import type {WorkersAI} from '../../utils/workers-ai';

export default defineHandler(async event=>{
  const owner=event.context.userId;
  const runtime=(event.req as Request & {runtime?:{cloudflare?:{env?:{AI?:WorkersAI}}}}).runtime;
  const routing=typeof runtime?.cloudflare?.env?.AI?.run==='function';
  const [chat,memory]=await Promise.allSettled([
    sql`select id from public.fsls_conversations where owner_id=${owner} limit 1`,
    sql`select key from fsls2.memories where owner_id=${owner} limit 1`,
  ]);
  return {chat:chat.status==='fulfilled',memory:memory.status==='fulfilled',routing};
});
