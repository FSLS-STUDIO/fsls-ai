import {defineHandler} from 'nitro';
import {assertBodySize,createError,readBody} from 'nitro/h3';
import {z} from 'zod';
import {requireFounder,config,limits} from '../../utils/platform';
import {sql} from '../../utils/db';

const change=z.discriminatedUnion('action',[
 z.object({action:z.literal('configure'),detail:config}),
 z.object({action:z.literal('rollback'),detail:z.object({version:z.number().int().positive()})}),
 z.object({action:z.literal('override'),uid:z.string().min(1),detail:limits.partial()}),
 z.object({action:z.enum(['approve','reject','activate','extend','expire','downgrade','revoke','reset','suspend','reinstate']),uid:z.string().min(1),detail:z.object({expires:z.string().datetime().nullable().optional()})})
]);
export default defineHandler(async event=>{
 const actor=event.context.userId as string;
 requireFounder(actor);
 if(event.method==='POST'){
  assertBodySize(event,32000);
  const r=change.safeParse(await readBody(event));
  if(!r.success)throw createError({statusCode:400,statusMessage:'Invalid control settings'});
  const x=r.data;
  try {await sql`select fsls2.manage(${actor},${'uid' in x?x.uid:null},${x.action},${JSON.stringify(x.detail)}::jsonb)`;}
  catch {throw createError({statusCode:409,statusMessage:'Check the account state, version, zone or expiration'})}
  return {ok:true};
 }
 if(event.method!=='GET')throw createError({statusCode:405});
 const [settings,users,stats,audit,versions]=await sql.transaction([
  sql`select version,config from fsls2.settings order by version desc limit 1`,
  sql`select uid,email,joined,suspended,status,expires,requested,overrides,pro and (expires is null or expires>now()) paid,
  coalesce((select sum((units->>'messages')::int) from fsls2.events where uid=a.uid and state='ok' and at>=greatest(a.reset_at,fsls2.window_start((select config from fsls2.settings order by version desc limit 1),now()))),0)::int used
  from fsls2.accounts a order by (status='pending') desc,joined desc`,
  sql`with bounds as (select fsls2.window_start(config,now()) d from fsls2.settings order by version desc limit 1)
  select assistant,provider,tier,at>=d today,at>=date_trunc('month',now()) thismonth,state,count(*)::int requests,round(avg(latency)) ms,sum((units->>'input')::bigint) inputs,sum((units->>'output')::bigint) outputs,sum(reserve) estimated,sum(actual) actual,count(*) filter(where reserve is null)::int unpriced from fsls2.events,bounds where at>=least(d,date_trunc('month',now())) and assistant<>'legacy' group by 1,2,3,4,5,6`,
  sql`select actor,target,at,action,id from fsls2.audit order by id desc limit 100`,
  sql`select version,changed from fsls2.settings order by version desc limit 50`
 ]);
 return {settings:settings[0],users,stats,audit,versions,founderId:actor};
});
