import {useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {chatApi} from '@/lib/chat';
import {personalities,traits,type Personal,type Memory} from '@/lib/personal';

const labels={length:'Response length',formality:'Formality',enthusiasm:'Enthusiasm',humor:'Humor',emoji:'Emoji frequency',technicalDetail:'Technical detail',conversation:'Conversational style',creativity:'Creativity',explanationDepth:'Explanation depth'};
export function Personalization({id,value,change,legacy}:{id:string;value:Personal;change:(p:Personal)=>void;legacy:string}){
  const client=useQueryClient();
  const key=['memory',id];
  const entries=useQuery({queryKey:key,queryFn:()=>chatApi<Memory[]>('/memory'),retry:false,gcTime:0});
  const [editing,setEditing]=useState<Memory>();
  const [clear,setClear]=useState(false);
  const update=useMutation({
    mutationFn:(body:object)=>chatApi<Memory[]>('/memory',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),
    onSuccess:data=>{client.setQueryData(key,data);setEditing(undefined);setClear(false)},
  });
  const set=<K extends keyof Personal>(name:K,next:Personal[K])=>change({...value,[name]:next});
  return <div className="grid gap-4">
    <section><h3>Personality</h3>
    <label>Base personality<select value={value.personality||'Default'} onChange={e=>set('personality',e.target.value as Personal['personality'])}>{personalities.map(p=><option key={p}>{p}</option>)}</select></label>
    <div className="grid gap-2 sm:grid-cols-3">{(Object.keys(traits) as (keyof typeof traits)[]).map(name=><label key={name}>{labels[name]}<select value={value.traits?.[name]||''} onChange={e=>{
      const next={...value.traits};
      if(!e.target.value)delete next[name];else Object.assign(next,{[name]:e.target.value});
      set('traits',next);
    }}><option value="">Preset default</option>{traits[name].map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
    <button type="button" onClick={()=>change({...value,personality:'Default',traits:{}})}>Reset personality</button></section>
    <section><h3>Custom instructions</h3>
    <label><input type="checkbox" checked={value.instructionsEnabled!==false} onChange={e=>set('instructionsEnabled',e.target.checked)}/> Apply custom instructions</label>
    <label>What FSLS AI should know<textarea maxLength={1200} rows={3} value={value.about||''} onChange={e=>set('about',e.target.value)}/></label>
    <label>How FSLS AI should respond<textarea maxLength={1200} rows={3} value={value.guidance??legacy} onChange={e=>set('guidance',e.target.value)}/></label>
    <button type="button" onClick={()=>change({...value,about:'',guidance:''})}>Clear instructions</button></section>
    <section><h3>Memory</h3>
    <p>When enabled, FSLS AI saves supported preferences and project details you state directly. All assistants may receive a small selection of relevant memories. Avoid sharing sensitive details.</p>
    <label><input type="checkbox" checked={!!value.memoryEnabled} onChange={e=>set('memoryEnabled',e.target.checked)}/> Enable personal memory</label>
    {entries.isError&&<p role="alert">{entries.error.message}</p>}
    {entries.isPending&&<p>Loading memories…</p>}
    {entries.data?.length===0&&<p>No saved memories.</p>}
    {entries.data?.map(m=><div key={m.key} className="border-t border-[var(--line)] py-2">
      {editing?.key===m.key?<><label>Memory text<input maxLength={240} value={editing.value} onChange={e=>setEditing({...editing,value:e.target.value})}/></label>
        <button disabled={update.isPending} onClick={()=>update.mutate({action:'edit',key:m.key,value:editing.value})}>Save memory</button><button onClick={()=>setEditing(undefined)}>Cancel edit</button>
      </>:<><p>{m.value}</p><small>{m.category} · {new Date(m.updatedAt).toLocaleDateString()} {m.source&&<a href={'/?chat='+m.source}> · Open source chat</a>}</small>
      <div><button onClick={()=>setEditing(m)}>Edit</button><button disabled={update.isPending} onClick={()=>update.mutate({action:'delete',key:m.key})}>Delete</button></div></>}
    </div>)}
    {!!entries.data?.length&&(clear?<div><p>Remove all saved memories from your account?</p><button disabled={update.isPending} onClick={()=>update.mutate({action:'clear'})}>Confirm clear</button><button onClick={()=>setClear(false)}>Cancel</button></div>:<button onClick={()=>setClear(true)}>Clear all memories</button>)}
    {update.isError&&<p role="alert">{update.error.message}</p>}</section>
    <section><h3>Conversation intelligence</h3>
    <label><input type="checkbox" checked={!!value.historyEnabled} onChange={e=>set('historyEnabled',e.target.checked)}/> Reference previous conversations</label>
    <p>FSLS AI may use short, relevant excerpts from your saved chats. Turning this off keeps your chat history available in the sidebar.</p></section>
    <section><h3>Privacy</h3><p>Deleting a memory leaves the source conversation intact. Delete the source chat or disable past conversation referencing to prevent it from being retrieved. Temporary chats keep transcripts in the current tab, and provider and usage records may still be retained.</p>
    <button onClick={()=>change({personality:'Default',traits:{},about:'',guidance:'',instructionsEnabled:false,memoryEnabled:false,historyEnabled:false})}>Reset personalization</button></section>
  </div>;
}
