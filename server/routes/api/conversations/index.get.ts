import { defineHandler } from 'nitro';
import { sql } from '../../../utils/db';

export default defineHandler(async (event) => {
  return sql`SELECT id, title, updated_at AS "updatedAt" FROM public.fsls_conversations WHERE owner_id = ${event.context.userId} ORDER BY updated_at DESC`;
});
