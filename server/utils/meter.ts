export type Meter = (provider:string, data:unknown)=>void;
type Usage={usage?:{input_tokens?:number;output_tokens?:number;prompt_tokens?:number;completion_tokens?:number};usageMetadata?:{promptTokenCount?:number;totalTokenCount?:number}};
export function meter(){
 const totals={input:0,output:0,providers:new Set<string>(),measured:false};
 const record:Meter=(provider,data)=>{
  totals.providers.add(provider);
  const {usage:u,usageMetadata:g}=(data||{}) as Usage;
  const input=u?.input_tokens??u?.prompt_tokens??g?.promptTokenCount;
  const output=u?.output_tokens??u?.completion_tokens??(g?.totalTokenCount!==undefined?g.totalTokenCount-(input||0):undefined);
  if(input!==undefined && output!==undefined && Number.isSafeInteger(input)&&Number.isSafeInteger(output)&&input>=0&&output>=0){
   totals.measured=true;totals.input+=input;totals.output+=output;
  }
 };
 return {totals,record};
}
export type Routing={record?:Meter;preferred?:'auto'|'openai'|'claude'|'gemini';fallback?:boolean;maxLevel?:'medium'|'high';personal?:string};
