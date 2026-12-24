import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link,useLocation} from 'react-router-dom';
import {chatApi} from '@/lib/chat';
import {useAuthSession} from '@/lib/auth-client';
import {useAccount} from '@/components/Account';
import {FslsBrand} from '@/components/FslsBrand';
import Index from './Index';
import './startup.css';

const sessionKey='fsls-model-3-entered';
const stages=[
  ['Waking up the models…','routing'],
  ['Supercharging intelligence…','routing'],
  ['Contacting our super cool servers…','chat'],
  ['Loading FSLS AI OS…','local'],
  ['Calibrating AERIS…','routing'],
  ['Preparing FORGE engineering systems…','routing'],
  ['Synchronizing memory…','memory'],
  ['Establishing secure connections…','auth'],
  ['Almost there…','account'],
  ['Welcome aboard!','ready'],
] as const;

export default function Startup(){
  const location=useLocation();
  const [entered,enter]=useState(()=>{try{return sessionStorage.getItem(sessionKey)==='1'}catch{return false}});
  if(entered||new URLSearchParams(location.search).has('chat'))return <Index/>;
  return <Boot onEnter={()=>{try{sessionStorage.setItem(sessionKey,'1')}catch{/* private browsing */}enter(true)}}/>;
}

function Boot({onEnter}:{onEnter:()=>void}){
  const session=useAuthSession();
  const user=session.data?.user;
  const verified=!!user?.emailVerified;
  const profile=useAccount(verified?user.id:undefined);
  const readiness=useQuery({
    queryKey:['startup',user?.id],
    queryFn:({signal})=>chatApi<{chat:boolean;memory:boolean;routing:boolean}>('/startup',{signal:AbortSignal.any([signal,AbortSignal.timeout(7000)])}),
    enabled:verified,retry:false,staleTime:300000,refetchOnWindowFocus:false,
  });
  const [timedOut,setTimedOut]=useState(false);
  useEffect(()=>{
    const timeout=window.setTimeout(()=>setTimedOut(true),8000);
    return ()=>window.clearTimeout(timeout);
  },[]);
  const pending=session.isPending || verified&&(profile.isPending||readiness.isPending);
  const ready=verified&&profile.isSuccess&&!!readiness.data?.chat&&!!readiness.data.memory&&readiness.data.routing
    && !profile.data.maintenance&&!profile.data.suspended;
  const failed=verified&&!pending&&!ready;
  const checks={
    auth:!session.isPending&&verified,
    chat:!!readiness.data?.chat,
    routing:!!readiness.data?.routing,
    local:true,
    memory:!!readiness.data?.memory,
    account:profile.isSuccess,
    ready,
  };
  const progress=10*stages.filter(([,key])=>checks[key]).length;
  const current=stages.findIndex(([,key])=>!checks[key]);
  const name=profile.data?.prefs.name?.trim()||user?.name?.trim();
  async function retry(){
    setTimedOut(false);
    const timer=window.setTimeout(()=>setTimedOut(true),8000);
    try{await Promise.all([profile.refetch(),readiness.refetch()])}
    finally{clearTimeout(timer)}
  }

  return <main className="startup" aria-label="FSLS AI Model 3 startup">
    <div className="startup-stars" aria-hidden="true"/>
    <section className="startup-panel">
      <div className="startup-core" aria-hidden="true"><div/><div/><FslsBrand className="startup-logo"/></div>
      <p className="startup-model">MODEL 3</p>
      <h1>FSLS AI</h1>
      <div aria-live="polite">
        {ready?<><h2>Hello, {name||'pilot'}.</h2><p>Welcome to FSLS AI.</p><p>Your intelligence ecosystem is ready.</p></>:
          failed||timedOut?<p>Some services are unavailable or still responding. You can retry or enter FSLS AI.</p>:
          !session.isPending&&!verified?<p>Sign in with a verified account to initialize chat and memory.</p>:
          <p>Checking your session and available services…</p>}
      </div>
      {(verified||session.isPending)&&<>
        <div className="startup-progress"><span>Startup checks</span><strong>{progress}%</strong></div>
        <progress value={progress} max={100} aria-label="Startup checks complete"/>
        <ol>{stages.map(([label,key],i)=><li key={label} data-done={checks[key]} aria-current={i===current&&pending&&!timedOut?'step':undefined}>
          <span aria-hidden="true">{checks[key]?'✓':i===current&&pending&&!timedOut?'●':'○'}</span>{label}
          <span className="sr-only">{checks[key]?' complete':failed?' incomplete':''}</span>
        </li>)}</ol>
      </>}
      {(!session.isPending&&!verified)&&<Link className="startup-enter" to="/auth/sign-in">Sign in</Link>}
      {verified&&(failed||timedOut)&&<button className="startup-retry" onClick={()=>void retry()}>Retry checks</button>}
      {(!pending||timedOut||ready)&&<button className="startup-enter" onClick={onEnter}>ENTER FSLS AI</button>}
    </section>
  </main>;
}
