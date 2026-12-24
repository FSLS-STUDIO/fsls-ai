export const workersModel = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export type WorkersAI = {run(model:string, input:object):Promise<unknown>};
export const workersGeneration = {provider:'llama',model:workersModel} as const;

export async function workersReply(
  ai:WorkersAI, messages:{role:string;content:string}[], maxTokens:number,
  schema?:object, record?:(provider:string,data:unknown)=>void,
){
  const result=await ai.run(workersModel,{
    messages,max_tokens:maxTokens,stream:false,
    ...(schema&&{response_format:{type:'json_schema',json_schema:schema}}),
  }) as {response?:unknown};
  record?.('llama',result);
  const output=typeof result.response==='string'?result.response.trim():
    result.response && typeof result.response==='object'?JSON.stringify(result.response):'';
  if(!output)throw Error('Workers AI returned an empty response');
  return output;
}
