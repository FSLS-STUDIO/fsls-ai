import { createError } from 'nitro/h3';
import type { Level } from '../../src/lib/chat';

export const claudeModel = 'claude-sonnet-5-5';
export type Keys = { openai?: string; gemini?: string; claude?: string };

export class ClaudeUnavailable extends Error {
  constructor(readonly status: number) { super('Claude unavailable'); }
}

export function claudeError(error: unknown) {
  const status = error instanceof ClaudeUnavailable ? error.status : 0;
  const detail = status === 401 || status === 403 ? 'Claude rejected the API key or model access. Check the Anthropic secret and permissions.'
    : status === 404 ? 'Claude Sonnet 5.5 is unavailable for this account. Select another provider.'
    : status === 429 ? 'Claude reached a usage limit. Try again later or choose Gemini.'
    : status === 400 || status === 402 ? 'Claude rejected the request. Check Anthropic credits, model access and request size.'
    : status === 413 ? 'Claude reached the output limit. Ask for a smaller change.'
    : 'Claude could not complete this request. Try a shorter prompt or switch providers.';
  return createError({ statusCode: 502, data: { detail } });
}

type Turn = {role:'user'|'assistant';content:string};
export async function askClaude(key:string, system:string, input:Turn[], schema:object, effort:Level, maxTokens:number, image?:string) {
  const messages=input.map(({role,content},i)=>({
    role, content: image && i===input.length-1 ? [
      {type:'image', source:{type:'base64',media_type:image.startsWith('iVBOR')?'image/png':'image/jpeg',data:image}},
      {type:'text',text:content || 'Describe the image.'}
    ] : content
  }));
  const response=await fetch('https://api.anthropic.com/v1/messages',{
    method:'POST', redirect:'error', signal:AbortSignal.timeout(110000),
    headers:{'content-type':'application/json','anthropic-version':'2023-06-01','x-api-key':key},
    body:JSON.stringify({
      model:claudeModel,system,messages,max_tokens:maxTokens,
      output_config:{effort, format:{type:'json_schema',schema}}
    })
  });
  if(!response.ok) throw new ClaudeUnavailable(response.status);
  const data=await response.json() as {stop_reason?:string;content?:{type:string;text?:string}[]};
  if(data.stop_reason==='max_tokens') throw new ClaudeUnavailable(413);
  if(data.stop_reason!=='end_turn') throw new Error('Incomplete response');
  const raw=data.content?.filter(block=>block.type==='text').map(block=>block.text).join('');
  if(!raw) throw new Error('Missing response');
  return raw;
}

export function canFallback(error:unknown) {
  return error instanceof ClaudeUnavailable && [400,401,402,403,404,429,500,502,503,529].includes(error.status);
}