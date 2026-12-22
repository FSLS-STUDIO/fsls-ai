import {defineHandler} from 'nitro';
import {assertBodySize,createError,readBody} from 'nitro/h3';
import {z} from 'zod';
import {account,founder,prefs,publicCapabilities} from '../../utils/platform';
import {sql} from '../../utils/db';

export default defineHandler(async event=>{
 const u=event.context.verifiedUser as import('../../utils/platform').User;
 const p=await account(u);
 if(event.method==='POST'){
  assertBodySize(event,10000);
  const parsed=z.union([z.object({action:z.literal('request')} ).strict(),z.object({action:z.literal('save'),prefs}).strict()]).safeParse(await readBody(event));
  if(!parsed.success||p.suspended) throw createError({statusCode:400,statusMessage:'Account update unavailable'});
  if(parsed.data.action==='save'){
   await sql`update fsls2.accounts set prefs=${JSON.stringify(parsed.data.prefs)}::jsonb where uid=${u.id}`;
  }else{
   const rows=await sql`update fsls2.accounts set status='pending',pro=false,requested=now() where uid=${u.id} and status<>'pending' and (not pro or expires<=now()) and (requested is null or requested<now()-interval '1 minute') returning uid`;
   if(!rows.length)throw createError({statusCode:409,statusMessage:'Request already submitted or temporarily unavailable'});
  }
  return {ok:true};
 }
 if(event.method!=='GET')throw createError({statusCode:405});
 const [row]=await sql`select joined, (select config->'assistants' from fsls2.settings where version=${p.version}) rules from fsls2.accounts where uid=${u.id}`;
 return {...p,founder:founder(u.id),joined:row.joined,capabilities:publicCapabilities(p,row.rules)};
});
