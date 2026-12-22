import { personalSchema } from '../../src/lib/personal';
import {z} from 'zod';
import {createError} from 'nitro/h3';
import {sql} from './db';

export const ids=['auto','aeris','forge','radar','vector','atlas'] as const;
const provider=z.enum(['auto','openai','gemini','claude']);
const count=z.number().int().min(0).max(1000000000);
const units=z.object({messages:count,reasoning:count,premium:count,web:count,deep:count,uploads:count,coding:count,images:count,long:count,input:count,output:count}).strict();
export const limits=units.extend({seconds:count.max(3600),concurrent:count.min(1).max(8)}).strict();
const rule=z.object({enabled:z.boolean(),premium:z.boolean(),limits:units.partial(),provider,fallback:z.boolean(),reserveMicros:count.min(1),maxLevel:z.enum(['medium','high'])}).partial().strict();
export const config=z.object({global:limits,Free:limits.partial(),Pro:limits.partial(),Administrator:limits.partial(),zone:z.string().min(1).max(80),hour:count.max(23),maintenance:z.boolean(),announcement:z.string().max(300),assistants:z.object({auto:rule,aeris:rule,forge:rule,radar:rule,vector:rule,atlas:rule}).partial().strict(),dailyMicros:count.nullable(),alertMicros:count.nullable()}).strict();
export const prefs=z.object({name:z.string().trim().max(64),avatar:z.string().max(8),theme:z.enum(['dark','light']),compact:z.boolean(),instructions:z.string().max(1200),assistant:z.enum(ids),style:z.enum(['balanced','concise','detailed']),hideHistory:z.boolean(),personal:personalSchema.optional()}).strict();
export type Rule=z.infer<typeof rule>;
export type Profile={recent?:{provider:string;ms:number;failures:number}[];plan:string;status:string;limits:Record<string,number>;used:Record<string,number>;prefs:Partial<z.infer<typeof prefs>>;rule:Rule;version:number;maintenance:boolean;suspended:boolean;announcement:string;nextReset:string;expires?:string};
export type User={id:string;email:string;name:string;createdAt?:string};
export function founder(uid:string){return !!uid && uid===process.env.FSLS_FOUNDER_ID?.trim()}
export function requireFounder(uid:string){
 if(!founder(uid)) throw createError({statusCode:403,statusMessage:'Founder access required'});
}
export async function account(u:User,aid=''){
 await sql`insert into fsls2.accounts(uid,email,joined) values(${u.id},${u.email},coalesce(${u.createdAt||null}::timestamptz,now())) on conflict(uid) do update set email=excluded.email where fsls2.accounts.email<>excluded.email`;
 const [row]=await sql`select fsls2.snapshot(${u.id},${founder(u.id)},${aid}) s, (select json_agg(t) from (select provider,round(avg(latency))::int ms,count(*) filter(where state='failed')::int failures from fsls2.events where assistant=${aid} and at>now()-interval '15 minutes' and provider is not null group by provider having count(*)>=3) t) recent`;
 return {...row.s,...(aid?{recent:row.recent||[]}: {})} as Profile;
}
export const capabilities = [
 ['messages',ids],['reasoning',ids],['web',['auto','aeris','atlas','radar','vector']],['deep',['aeris','atlas','radar','vector']],
 ['uploads',['auto']],['images',['auto']],['coding',['auto','forge']],['long',ids],
 ['execution',[]],['persistentMemory',ids],['conversationIntelligence',ids],['documents',[]]
] as const;
export function publicCapabilities(p:Profile,rules:Record<string,Rule>){
 const web=!!(process.env.OPENAI_API_KEY||process.env.OPEN_API_KEY||process.env.GEMINI_API_KEY);
 return capabilities.map(([id,list])=>{
 const assistants=list.filter(a=>rules[a]?.enabled!==false && (!rules[a]?.premium||p.limits.premium>0) && (rules[a]?.limits as Record<string,number>|undefined)?.[id]!==0);
 return {id,assistants,limit:id==='persistentMemory'?100:p.limits[id]||0,units:1,available:!!(assistants.length&&(id==='persistentMemory'?p.prefs.personal?.memoryEnabled:id==='conversationIntelligence'?p.prefs.personal?.historyEnabled:p.limits[id])&&(!['web','images','deep'].includes(id)||web)&&(id!=='deep'||p.limits.web))};
 });
}
