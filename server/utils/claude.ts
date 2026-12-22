import type {Meter,Routing} from './meter';
import { createError } from 'nitro/h3';
import { identityInstructions, type Assistant } from './identity';
import type { Level } from '../../src/lib/chat';

export const claudeModel = 'claude-sonnet-5-5';
export type Keys = Routing & { openai?: string; gemini?: string; claude?: string };

export class ClaudeUnavailable extends Error {
  constructor(readonly status: number) { super('Claude unavailable'); }
}

class ReplyIssue extends Error {}
export class ClaudeRefusal extends ReplyIssue {}

export function claudeError(error: unknown) {
  const status = error instanceof ClaudeUnavailable ? error.status : 0;
  const detail = error instanceof ReplyIssue ? error.message
    : error instanceof Error && ['TimeoutError','AbortError'].includes(error.name) ? 'Claude timed out before finishing. Try one file at a time or lower the reasoning level.'
    : error instanceof Error && error.name === 'ZodError' ? 'The Claude reply did not fit the expected format. For code, use simple filenames and keep the project under 24 files and 180,000 characters.'
    : error instanceof SyntaxError ? 'Claude returned incomplete JSON. Request a smaller edit.'
    : error instanceof TypeError ? 'FSLS AI could not connect to Claude or read the response. Retry in a moment.'
    : status === 401 || status === 403 ? 'Claude rejected the API key or model access. Check the Anthropic secret and permissions.'
    : status === 404 ? 'Claude Sonnet 5.5 is unavailable for this account. Select another provider.'
    : status === 429 ? 'Claude reached a usage limit. Try again later or choose Gemini.'
    : status === 400 || status === 402 ? 'Claude rejected the request. Check Anthropic credits, model access and request size.'
    : status === 413 ? 'The request is too large for Anthropic. Reduce the project or image size.'
    : status >= 500 ? 'Anthropic is temporarily unavailable (HTTP ' + status + '). Retry shortly or select Gemini.'
    : status ? 'Anthropic returned HTTP ' + status + '. Check API access and billing.'
    : 'FSLS AI could not process the Claude reply. Check the response format and project size.';
  return createError({ statusCode: 502, data: { detail } });
}

type Turn = {role:'user'|'assistant';content:string};
export async function askClaude(key:string, system:string, input:Turn[], schema:object|null, effort:Level, maxTokens:number, image?:string, assistant:Assistant = 'fsls', model = claudeModel, record?:Meter) {
  const messages=input.map(({role,content},i)=>({
    role, content: image && i===input.length-1 ? [
      {type:'image', source:{type:'base64',media_type:image.startsWith('iVBOR')?'image/png':'image/jpeg',data:image}},
      {type:'text',text:content || 'Describe the image.'}
    ] : content
  }));
  if(!input.length) throw new ReplyIssue('No recent message fit in the context window. Start a new chat or shorten the message.');
  // Workers before 2026-12-22 reject redirect: error before making a request. Never follow redirects with the API key.
  const send=()=>fetch('https://api.anthropic.com/v1/messages',{
    method:'POST', redirect:'manual', signal:AbortSignal.timeout(110000),
    headers:{'content-type':'application/json','anthropic-version':'2023-06-01','x-api-key':key},
    body:JSON.stringify({
      model,system:identityInstructions(assistant, {provider:'claude',model}) + '\n' + system,messages,max_tokens:maxTokens,
      output_config:{effort, ...(schema && {format:{type:'json_schema',schema}})}
    })
  });
  let response=await send();
  if(!schema && [503,529].includes(response.status) && !response.headers.has('retry-after')){
    await response.body?.cancel();
    await new Promise(resolve=>setTimeout(resolve,1200));
    response=await send();
  }
  if(response.status >= 300 && response.status < 400) {
    throw new ReplyIssue('Anthropic returned an unexpected redirect. FSLS AI stopped the request.');
  }
  if(!response.ok) {
    if(response.status===400) {
      const body=await response.json().catch(()=>null) as {error?:{message?:string}}|null;
      const msg=body?.error?.message || '';
      if(/credit balance|billing|insufficient credits/i.test(msg)) throw new ReplyIssue('Anthropic reports insufficient API credits. Check billing in the Anthropic Console.');
      if(/prompt is too long|context window|too many tokens/i.test(msg)) throw new ReplyIssue('This request exceeds Claude’s context window. Reduce the project or start a shorter conversation.');
      if(/output_config|json_schema|unsupported schema/i.test(msg)) throw new ReplyIssue('Anthropic rejected the structured response format. Check the selected Claude model.');
    }
    throw new ClaudeUnavailable(response.status);
  }
  const data=await response.json().then(d=>{record?.('claude',d);return d;}) as {stop_reason?:string;content?:{type:string;text?:string}[]};
  if(data.stop_reason==='max_tokens') throw new ReplyIssue('Claude reached the output limit. Ask for fewer files or a smaller edit.');
  if(data.stop_reason==='refusal') throw new ClaudeRefusal('Claude declined this request.');
  if(data.stop_reason!=='end_turn' && data.stop_reason!=='stop_sequence') throw new ReplyIssue('Claude stopped before completing the response. Try a smaller task.');
  const raw=data.content?.filter(block=>block.type==='text').map(block=>block.text).join('');
  if(!raw) throw new ReplyIssue('Claude finished without returning an answer. Try a lower reasoning level.');
  return schema ? raw.trim().replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i, '$1') : raw.trim();
}

export function canFallback(error:unknown) {
  return error instanceof ClaudeUnavailable && [400,401,402,403,404,429,500,502,503,529].includes(error.status);
}