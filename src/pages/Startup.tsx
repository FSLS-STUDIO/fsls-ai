import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router-dom';
import {chatApi} from '@/lib/chat';
import {useAuthSession} from '@/lib/auth-client';
import {useAccount} from '@/components/Account';
import {FslsBrand} from '@/components/FslsBrand';
import Index from './Index';
import './startup.css';

const stageDuration=700;
const bootDuration=7000;
const stages=[
  'Waking up the models…',
  'Supercharging intelligence…',
  'Contacting our super cool servers…',
  'Loading FSLS AI OS…',
  'Calibrating AERIS…',
  'Preparing FORGE engineering systems…',
  'Synchronizing memory…',
  'Establishing secure connections…',
  'Almost there…',
  'Welcome aboard!',
] as const;

export default function Startup(){
  const [entered,enter]=useState(false);
  useEffect(()=>{
    function onRestore(event:PageTransitionEvent){if(event.persisted)enter(false)}
    window.addEventListener('pageshow',onRestore);
    return ()=>window.removeEventListener('pageshow',onRestore);
  },[]);
  return entered?<Index/>:<Boot onEnter={()=>enter(true)}/>;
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
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{
    const start=performance.now();
    const timer=window.setInterval(()=>{
      const time=performance.now()-start;
      setElapsed(Math.min(time,bootDuration));
      if(time>=bootDuration)window.clearInterval(timer);
    },50);
    return ()=>window.clearInterval(timer);
  },[]);
  useEffect(()=>{
    const timeout=window.setTimeout(()=>setTimedOut(true),8000);
    return ()=>window.clearTimeout(timeout);
  },[]);
  const pending=session.isPending || verified&&(profile.isPending||readiness.isPending);
  const ready=verified&&profile.isSuccess&&!!readiness.data?.chat&&!!readiness.data.memory&&readiness.data.routing
    && !profile.data.maintenance&&!profile.data.suspended;
  const failed=verified&&!pending&&!ready;
  const stageIndex=Math.min(stages.length-1,Math.floor(elapsed/stageDuration));
  const animationDone=elapsed>=bootDuration;
  const completed=animationDone&&(!pending||timedOut);
  const progress=completed&&ready?100:Math.min(99,Math.floor(100*elapsed/bootDuration));
  const stageMessage=stageIndex<stages.length-1?stages[stageIndex]:
    ready?'Welcome aboard!':pending&&!timedOut?'Finishing startup checks…':verified||timedOut?'Startup checks finished':'Welcome to FSLS AI';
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
      <div className="startup-stage" aria-live="polite" aria-atomic="true">
        <p key={stageMessage} className={animationDone?'':'startup-stage-motion'}>{stageMessage}</p>
      </div>
      <div className="startup-progress"><span>Startup sequence</span><strong>{progress}%</strong></div>
      <progress value={progress} max={100} aria-label="Startup sequence progress"/>
      {completed&&<div className="startup-verdict" role="status">
        {ready?<><h2>Hello, {name||'pilot'}.</h2><p>Welcome to FSLS AI.</p><p>Your intelligence ecosystem is ready.</p></>:
          failed||timedOut?<p>Some services are unavailable or still responding. You can retry or enter FSLS AI.</p>:
          <p>Sign in with a verified account to initialize chat and memory.</p>}
      </div>}
      {completed&&!session.isPending&&!verified&&<Link className="startup-enter" to="/auth/sign-in">Sign in</Link>}
      {completed&&verified&&(failed||timedOut)&&<button className="startup-retry" onClick={()=>void retry()}>Retry checks</button>}
      {completed&&<button className="startup-enter" onClick={onEnter}>ENTER FSLS AI</button>}
    </section>
  </main>;
}
