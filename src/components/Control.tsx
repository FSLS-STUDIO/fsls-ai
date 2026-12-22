import {useState} from 'react';
import {useQuery,useQueryClient,useMutation} from '@tanstack/react-query';
import {chatApi} from '@/lib/chat';
type User={uid:string;email:string;used:number;paid:boolean;suspended:boolean;status:string;expires?:string;overrides:Record<string,number>};
type Stat={tier:string;provider:string;assistant:string;state:string;today:boolean;thismonth:boolean;requests:number;inputs:string;outputs:string;ms:string;estimated:string|null;actual:string|null;unpriced:number};
type Report={users:User[];stats:Stat[];founderId:string;settings:{version:string;config:{alertMicros:number|null;[key:string]:unknown}};audit:{id:string;at:string;target:string;action:string}[];versions:{version:string;changed:string}[]};
export function Control(){
 const client=useQueryClient();
 const {data:d,error,refetch}=useQuery({queryKey:['control'],queryFn:()=>chatApi<Report>('/control'),retry:false,gcTime:0});
 const [filter,setFilter]=useState(''),[section,setSection]=useState('Accounts'),[notice,setNotice]=useState('');
 const apply=useMutation({mutationFn:(payload:object)=>chatApi('/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),onSuccess:()=>{void refetch();void client.invalidateQueries({queryKey:['account']});setNotice('Saved to audit log')}});
 if(!d)return <p>{error?.message||'Checking access…'}</p>;
 function change(action:string,u?:User,detail:object={}){
  setNotice('');
  try{
   if(action==='override'){
    const input=prompt('Enter daily overrides as JSON, for example {"messages":60}. Use {} to clear.',JSON.stringify(u?.overrides));
    if(input===null)return;
    detail=JSON.parse(input);
   }
   if(['approve','extend','activate'].includes(action)){
    const date=prompt('Expiration date in UTC (YYYY-MM-DD). Leave blank for ongoing access.');
    if(date===null)return;
    detail={expires:date?new Date(date+'T00:00:00Z').toISOString():null};
   }
   if(confirm('Confirm '+action+' for '+(u?.email||'the platform')+'? '+JSON.stringify(detail)))apply.mutate({action,uid:u?.uid,detail});
  }catch{setNotice('Check the date or JSON format.')}
 }
 const today=d.stats.filter(s=>s.today);
 const count=(rows:Stat[])=>rows.reduce((n,r)=>n+r.requests,0);
 const ok=count(today.filter(s=>s.state==='ok'));
 const estimate=(rows:Stat[])=>rows.reduce((n,r)=>n+Number(r.estimated),0);
 const paid=d.users.filter(u=>u.paid&&u.uid!==d.founderId).length;
 const active=d.users.filter(u=>u.used>0).length;
 const alert=d.settings.config.alertMicros;
 return <section className="grid min-w-0 gap-3"><h3>Control Center · v{d.settings.version}</h3>
 <p>{d.users.length} accounts · {active} active today · {d.users.filter(u=>u.uid!==d.founderId).length-paid} Free · {paid} Pro · {d.users.filter(u=>u.status==='pending').length} pending</p>
 <p>{ok} saved today · {count(today)?Math.round(100*ok/count(today))+'% success':'No traffic'} · Database online</p>
 {alert!==null&&estimate(today)>=alert&&<p role="alert">Daily spending alert reached.</p>}
 <nav className="flex gap-2 flex-wrap">{['Accounts','Telemetry','Configuration','Audit'].map(t=><button key={t} aria-pressed={section===t} onClick={()=>setSection(t)}>{t}</button>)}<button onClick={()=>void refetch()}>Refresh</button></nav>
 {section==='Accounts'&&<><input aria-label="Filter accounts" placeholder="Email, ID, pending, Pro, suspended…" value={filter} onChange={e=>setFilter(e.target.value)}/>
 {d.users.map(u=>{
 const plan=u.uid===d.founderId?'Administrator':u.paid?'Pro':'Free';
 const status=u.status==='approved'&&!u.paid?'expired':u.status;
 if(![u.uid,u.email,plan,status,u.suspended?'suspended':'active'].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))return null;
 return <div className="grid gap-2 border-t border-[var(--line)] pt-3" key={u.uid}><strong>{u.email}</strong><small>{plan} · {status} · {u.used} used {u.suspended&&' · Suspended'} {u.expires&&' · '+new Date(u.expires).toLocaleDateString()}</small>
 <div className="flex gap-2 flex-wrap">{[...(plan==='Administrator'?[]:[...(status==='pending'?['approve','reject']:u.paid?['extend','expire','revoke','downgrade']:['activate']),u.suspended?'reinstate':'suspend']),'override','reset'].map(op=><button disabled={apply.isPending} key={op} onClick={()=>change(op,u)}>{op}</button>)}</div></div>})}</>}
 {section==='Telemetry'&&<><p>Reserved estimate today · {estimate(today)} microdollars. Month · {estimate(d.stats.filter(s=>s.thismonth))} microdollars. Unpriced requests · {d.stats.reduce((n,s)=>n+s.unpriced,0)}. Actual invoice charges unavailable.</p>
 {d.stats.map((s,i)=><p key={i}>{s.today?'Today':'Earlier'} · {s.assistant} / {s.provider||'unreported'} / {s.tier} · {s.requests} {s.state} · mean {s.ms||'—'} ms · tokens {s.inputs} in / {s.outputs} out · {s.estimated??'unpriced'} µUSD</p>)}</>}
 {section==='Configuration'&&<><p>Daily budgets inherit global → plan → account. Assistant limits apply separately. Use an IANA zone and local reset hour. Enter estimates in millionths of USD. A spending cap blocks unpriced traffic.</p>
 <p>Assistant example <code>{'{"forge":{"enabled":true,"provider":"auto","fallback":true,"premium":false,"limits":{"coding":20}}}'}</code></p>
 <form key={d.settings.version} onSubmit={e=>{e.preventDefault();try{change('configure',undefined,JSON.parse(String(new FormData(e.currentTarget).get('config'))))}catch{setNotice('Invalid JSON')}}}>
 <textarea aria-label="Platform configuration" name="config" defaultValue={JSON.stringify(d.settings.config,null,2)} rows={16} className="font-mono"/><button disabled={apply.isPending}>Publish version</button></form>
 {d.versions.slice(1).map(v=><button key={v.version} onClick={()=>change('rollback',undefined,{version:Number(v.version)})}>Restore v{v.version} · {new Date(v.changed).toLocaleString()}</button>)}</>}
 {section==='Audit'&&d.audit.map(r=><p key={r.id}>{new Date(r.at).toLocaleString()} · {r.action} · {r.target||'Platform'}</p>)}
 <p role="status">{apply.error?.message||notice}</p></section>
}
