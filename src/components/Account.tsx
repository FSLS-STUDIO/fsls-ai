import {Personalization} from './Personalization';
import type {Personal} from '@/lib/personal';
import {useEffect,useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './ui/dialog';
import {chatApi,providerNames} from '@/lib/chat';
import {Control} from './Control';
type Preferences={personal?:Personal;name:string;avatar:string;assistant:'auto'|'aeris'|'forge'|'radar'|'vector'|'atlas';theme:'dark'|'light';style:'balanced'|'concise'|'detailed';instructions:string;compact:boolean;hideHistory:boolean};
type Account={plan:string;founder:boolean;limits:Record<string,number>;used:Record<string,number>;status:string;nextReset:string;announcement:string;joined:string;expires?:string;suspended:boolean;maintenance:boolean;prefs:Partial<Preferences>;capabilities:{id:string;available:boolean;assistants:string[]}[]};
type User={id:string;name:string;email:string};
export function useAccount(id?:string){
 const result=useQuery({queryKey:['account',id],queryFn:()=>chatApi<Account>('/account'),enabled:!!id,retry:false,refetchInterval:90000,refetchIntervalInBackground:false});
 const refresh=result.refetch;
 const reset=result.data?.nextReset;
 useEffect(()=>{
  if(!id)return;
  const listen=(e:StorageEvent)=>{if(e.key==='fsls-update')void refresh()};
  window.addEventListener('storage',listen);
  const timer=reset&&setTimeout(()=>void refresh(),Math.min(86401000,Math.max(5000,Date.parse(reset)-Date.now()+500)));
  return ()=>{window.removeEventListener('storage',listen);clearTimeout(timer)};
 },[refresh,id,reset]);
 return result;
}
export function signalUpdate(){try{localStorage.setItem('fsls-update',crypto.randomUUID())}catch{/* focus refresh remains available */}}
export function Usage({a,small=false}:{a:Account;small?:boolean}){
 const total=a.limits.messages,used=a.used.messages||0,pct=total?Math.min(100,Math.round(used*100/total)):100;
 return <div className="min-w-0 text-xs" aria-live="polite">
 <div className="flex justify-between gap-3"><strong>{a.plan}</strong><span>{used} / {total} messages</span></div>
 <div role="progressbar" aria-label="Daily messages used" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="my-2 h-1.5 overflow-hidden rounded-full bg-slate-500/25"><div className="h-full motion-safe:transition-all" style={{width:pct+'%',background:pct===100?'#ef4444':pct>=80?'#f59e0b':'linear-gradient(90deg,#3078e7,#67e0fc)'}}/></div>
 <p>{pct}% used · {Math.max(0,total-used)} remaining</p><p title={new Date(a.nextReset).toLocaleString()}>Resets {new Date(a.nextReset).toLocaleString(undefined,small?{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}:undefined)}</p></div>
}
export function AccountPanel({user,a,close}:{user:User;a:Account;close:()=>void}){
 const [tab,show]=useState('Usage');
 const [prefs,set]=useState<Preferences>({name:user.name||'',avatar:'',theme:'dark',assistant:'auto',style:'balanced',instructions:'',compact:false,hideHistory:false,...a.prefs});
 const client=useQueryClient();
 const save=useMutation({mutationFn:(action:string)=>chatApi('/account',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(action==='save'?{action,prefs}:{action})}),onSuccess:()=>{signalUpdate();void client.invalidateQueries({queryKey:['account']})}});
 return <Dialog open onOpenChange={v=>!v&&close()}><DialogContent className={'fsls-theme cockpit '+prefs.theme+' max-h-[90dvh] overflow-auto w-[94vw] sm:max-w-3xl'}>
 <DialogTitle>FSLS AI Model 3 · Account</DialogTitle><DialogDescription>{user.email}</DialogDescription>
 <nav className="flex gap-2 flex-wrap">{['Usage','Settings','Personalization','Privacy & security',...(a.founder?['Control Center']:[])].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>show(t)}>{t}</button>)}</nav>
 <Usage a={a}/>
 {tab==='Usage'&&<><h3>FSLS AI {a.plan}</h3><p role="status">Pro request · {a.status} {a.expires&&' · '+new Date(a.expires).toLocaleString()}</p>
 {a.plan==='Free'&&a.status!=='pending'&&<button disabled={save.isPending||a.suspended} onClick={()=>save.mutate('request')}>Request Pro access</button>}
 <p>Only the founder can approve Pro. No payment is taken.</p>
 <div className="grid gap-2 sm:grid-cols-2">{a.capabilities.map(c=><div key={c.id} className="rounded-xl border border-[var(--line)] p-3"><strong>{c.id}</strong> · {['persistentMemory','conversationIntelligence'].includes(c.id)?(c.available?'Enabled':'Off'):c.available?(a.used[c.id]||0)+' / '+a.limits[c.id]:'Unavailable'}<p className="text-xs">{c.available&&c.assistants.map(x=>x==='auto'?'FSLS AI':x.toUpperCase()).join(' · ')}</p></div>)}</div>
 <p>Input tokens {a.used.input||0} / {a.limits.input} · Output tokens {a.used.output||0} / {a.limits.output}. Estimates apply when counts are unavailable.</p></>}
 {tab==='Settings'&&<><div className="grid gap-3 sm:grid-cols-2">
 <label>Display name<input maxLength={64} value={prefs.name} onChange={e=>set({...prefs,name:e.target.value})}/></label>
 <label>Avatar initials or emoji<input maxLength={8} value={prefs.avatar} onChange={e=>set({...prefs,avatar:e.target.value})}/></label>
 <label>Appearance<select value={prefs.theme} onChange={e=>set({...prefs,theme:e.target.value as Preferences['theme']})}><option>dark</option><option>light</option></select></label>
 <label>Preferred assistant<select value={prefs.assistant} onChange={e=>set({...prefs,assistant:e.target.value as Preferences['assistant']})}><option value="auto">FSLS AI</option>{(['aeris','forge','radar','vector','atlas'] as const).map(id=><option key={id} value={id}>{providerNames[id]}</option>)}</select></label>
 <label>Response style<select value={prefs.style} onChange={e=>set({...prefs,style:e.target.value as Preferences['style']})}><option>balanced</option><option>concise</option><option>detailed</option></select></label>
 <label><input type="checkbox" checked={prefs.compact} onChange={e=>set({...prefs,compact:e.target.checked})}/> Compact conversation</label>
 <label><input type="checkbox" checked={prefs.hideHistory} onChange={e=>set({...prefs,hideHistory:e.target.checked})}/> Hide recent chats on screen</label></div>
 <button disabled={save.isPending} onClick={()=>save.mutate('save')}>Save preferences</button></>}
 {tab==='Personalization'&&<><Personalization id={user.id} value={prefs.personal||{}} legacy={prefs.instructions} change={personal=>set({...prefs,personal})}/><button disabled={save.isPending} onClick={()=>save.mutate('save')}>Save personalization</button></>}
 {tab==='Privacy & security'&&<><h3>Verified account</h3><p>Joined {new Date(a.joined).toLocaleDateString()}</p>
 <p>Conversations and attachments are stored on the server. Use Export in an open chat or Delete in its sidebar menu. Hiding history leaves saved data intact. Usage and audit records are retained separately.</p>
 <p>Use Sign out to end this session. Password changes, session lists, remote revocation, two-factor authentication, security notifications, profile photo uploads and self-service account deletion are unavailable here.</p></>}
 {tab==='Control Center'&&a.founder&&<Control/>}
 {save.isError&&<p role="alert">{save.error.message}</p>}{save.isSuccess&&<p role="status">Account updated</p>}
 </DialogContent></Dialog>
}
