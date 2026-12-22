import { sql } from './db';
import { forgetTarget, memoryCandidate, safeMemory } from './personal-rules';
import type { Personal, Memory } from '../../src/lib/personal';

const recall = /\b(remember|recall|previous|earlier|last (?:week|time|month)|yesterday|we (?:discussed|worked)|i tell you|continue)\b/i;
function keywords(q:string) {
  const stop = new Set('with about what which were was this that there when where from have your them yesterday earlier previous last doing working continue remember recall tell please'.split(' '));
  return [...new Set(q.toLowerCase().match(/[\p{L}\d][\p{L}\d-]{2,}/gu)||[])].filter(w=>!stop.has(w)).slice(0,14);
}

export async function personalContext(owner:string,id:string|null|undefined,question:string,p?:Personal) {
  const words=keywords(question);
  const recalling=recall.test(question);
  const target=forgetTarget(question);
  const memories = p?.memoryEnabled && !target && (words.length || recalling)
    ? await sql`SELECT key,category,value FROM fsls2.memories WHERE owner_id=${owner}
      AND EXISTS (SELECT 1 FROM fsls2.accounts WHERE uid=${owner} AND prefs#>>'{personal,memoryEnabled}'='true')
      AND (category='name' AND ${/\b(name|call me|remember)\b/i.test(question)} OR
      category IN ('interest','hobby','topic','goal','project','language') AND ${recalling} OR
      EXISTS (SELECT 1 FROM unnest(${words}::text[]) word WHERE strpos(lower(value),word)>0 OR category=word))
      ORDER BY updated_at DESC LIMIT 8` : [];
  if(target || !p?.historyEnabled || (!words.length && !recalling)) return {memories, excerpts:[]};
  const rows=await sql`WITH recent AS (
    SELECT id,title,updated_at,messages FROM public.fsls_conversations WHERE owner_id=${owner}
      AND id IS DISTINCT FROM ${id || null}::uuid ORDER BY updated_at DESC LIMIT 80
  ), candidates AS (
    SELECT id,title,updated_at,left(m->>'content',500) excerpt, ordinality,
      (SELECT count(*) FROM unnest(${words}::text[]) word WHERE strpos(lower(title||' '||left(m->>'content',500)),word)>0) score
    FROM recent CROSS JOIN LATERAL jsonb_array_elements(messages) WITH ORDINALITY AS turns(m,ordinality)
    WHERE m->>'role'='user' AND length(m->>'content')>=8
      AND (NOT ${/\byesterday\b/i.test(question)} OR updated_at::date=current_date-1)
      AND (NOT ${/\blast week\b/i.test(question)} OR (updated_at>=date_trunc('week',now())-interval '1 week' AND updated_at<date_trunc('week',now())))
  )
  SELECT id,title,updated_at,excerpt FROM candidates WHERE score>0 OR ${recalling && words.length<=1}
  ORDER BY score DESC,updated_at DESC,ordinality DESC LIMIT 12`;
  const seen=new Set<string>();
  const excerpts=[];
  for(const row of rows){
    if(seen.has(row.id)||!safeMemory(row.excerpt.slice(0,240))||!safeMemory(row.title)||row.excerpt.length>240)continue;
    seen.add(row.id);
    excerpts.push({id:String(row.id), title:String(row.title),date:new Date(row.updated_at).toISOString().slice(0,10), text:String(row.excerpt)});
    if(excerpts.length===3)break;
  }
  return {memories, excerpts};
}

export async function remember(owner:string,source:string,message:string) {
  const entry=memoryCandidate(message);
  if(!entry)return;
  await sql`WITH profile AS (
    SELECT uid FROM fsls2.accounts WHERE uid=${owner} AND prefs#>>'{personal,memoryEnabled}'='true' FOR UPDATE
  ) INSERT INTO fsls2.memories(owner_id,key,category,value,source)
    SELECT uid,${entry.key},${entry.category},${entry.value},${source}::uuid FROM profile
    WHERE EXISTS (SELECT 1 FROM public.fsls_conversations WHERE owner_id=${owner} AND id=${source})
      AND ((SELECT count(*) FROM fsls2.memories WHERE owner_id=${owner}) < 100
        OR EXISTS(SELECT 1 FROM fsls2.memories WHERE owner_id=${owner} AND key=${entry.key}))
    ON CONFLICT(owner_id,key) DO UPDATE SET value=excluded.value,source=excluded.source,updated_at=now()
    WHERE fsls2.memories.value IS DISTINCT FROM excluded.value`;
}
export async function forget(owner:string,target:string) {
  const mapped:Record<string,string>={interests:'interest',hobbies:'hobby',projects:'project',goals:'goal','preferred name':'name','programming language':'language'};
  const rows=await sql`DELETE FROM fsls2.memories WHERE owner_id=${owner} AND
   (${target}='*' OR key=${mapped[target]||target} OR lower(value)=${target}) RETURNING key`;
  return rows.length;
}
export async function listMemories(owner:string):Promise<Memory[]> {
  return await sql`SELECT key,category,value,CASE WHEN EXISTS (SELECT 1 FROM public.fsls_conversations c WHERE c.id=source AND c.owner_id=${owner}) THEN source END source,updated_at AS "updatedAt" FROM fsls2.memories WHERE owner_id=${owner} ORDER BY updated_at DESC LIMIT 100` as Memory[];
}
