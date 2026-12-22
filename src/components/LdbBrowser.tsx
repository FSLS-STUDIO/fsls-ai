import { useEffect, useRef, useState } from 'react';
import { Box, Download, Plane, Code2, MessageCircle } from 'lucide-react';
import { download } from './project';
import './fsls-ldb.js';

type Airline = { name:string; icao:string; iata:string; primary:string; secondary:string; accent:string; hub:string; operatedFams:string[]; defaultFam:string };
type Model = { blob?:Blob; url?:string; label:string; source:string; fam:string; variantKey?:string };
type Engine = {
  conceptJet(code:string):Model;
  getAirlines():Airline[];
  getTypecodeMap():Record<string,{fam:string;variantKey?:string}>;
  resolveAirline(query:string):Airline | null;
  getModelGlb(query:{airline:string;typecode:string;skipCloud?:boolean}):Promise<Model>;
};
const engine = (window as Window & { FslsStudioLdb?:Engine }).FslsStudioLdb!;
const airlines = engine.getAirlines().sort((a,b)=>a.name.localeCompare(b.name));
const types = engine.getTypecodeMap();
let loading: Promise<void> | undefined;
function viewer() {
  if (!loading) loading = new Promise<void>((resolve,reject)=>{
    const script=document.createElement('script');
    script.type='module';
    script.crossOrigin='anonymous';
    script.integrity='sha384-T4vc5AP9W2o3EVVQC6Is5mbKqFE2eysxg1XHwaZLquK0SjtY+4cLHoN3j1mK/MmB';
    script.src='https://cdn.jsdelivr.net/npm/@google/model-viewer@4.1.0/dist/model-viewer.min.js';
    script.onload=()=>resolve();
    script.onerror=()=>{loading=undefined; reject(new Error('Viewer unavailable'));};
    document.head.append(script);
  });
  return loading;
}

function Aircraft({model}:{model:Model}) {
  const host=useRef<HTMLDivElement>(null);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    const el=document.createElement('model-viewer');
    const url=URL.createObjectURL(model.blob!);
    let active=true;
    viewer().then(()=>{
      if (!active) return;
      el.addEventListener('error',()=>fail(true));
      el.style.cssText='width:100%;height:100%;';
      el.setAttribute('camera-controls','');
      el.setAttribute('auto-rotate','');
      el.setAttribute('alt',model.label);
      el.setAttribute('src',url);
      host.current?.replaceChildren(el);
    }).catch(()=>{if(active) fail(true)});
    return ()=>{active=false; el.remove();URL.revokeObjectURL(url)};
  },[model]);
  return failed ? <p>3D preview unavailable. You can still download the GLB.</p> :
    <div ref={host} className="h-52 rounded-xl bg-slate-800"/>;
}

type Props = {disabled:boolean; remaining:number; insert:(mode:'code'|'chat',text:string)=>void};
export function LdbBrowser({disabled,remaining,insert}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const request=useRef(0);
  const [query,search]=useState('');
  const [airline,choose]=useState(()=>engine.resolveAirline('WJA')!);
  const [type,setType]=useState('B38M');
  const [model,setModel]=useState<Model>();
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const resolved=query.trim() && engine.resolveAirline(query.trim());
  const results=airlines.filter(a=>a.icao===resolved?.icao || [a.icao,a.iata,a.name,a.hub].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const fam=types[type]?.fam || type;
  const options=[...new Set([...Object.keys(types),...airline.operatedFams])];
  const reset=()=>{request.current++;setBusy(false);setModel(undefined);setStatus('')};
  const description=['FSLS LDB',airline.name,airline.icao,airline.iata,type,fam,types[type]?.variantKey,
    'Palette '+[airline.primary,airline.secondary,airline.accent].filter(Boolean).join(' '),
    model && 'Resolved model '+model.fam+' via '+model.source].filter(Boolean).join(' · ');
  const current={airline,type,description};
  const [pin,setPin]=useState<typeof current>();
  const comparing=pin && (pin.airline.icao!==airline.icao || pin.type!==type);
  const comparePrompt=pin ? 'Compare these two FSLS LDB selections for a simulator. Discuss palette contrast, visibility at a distance and how to adapt each design to its airframe. Distinguish design suggestions from verified facts.\nA: '+pin.description+'\nB: '+description : '';
  const chat='Explain this aircraft and suggest a simulator livery design. '+description;
  const code='Build an interactive aircraft explorer using fsls-ldb.js with offline lookup, a generic palette study via window.FslsStudioLdb.conceptJet(icao).blob, and online GLB loading. Start with '+description;
  function applySelection(mode:'chat'|'code',text:string) {
    dialog.current?.close();
    insert(mode,text);
  }
  async function load() {
    const id=++request.current;
    setBusy(true);setStatus('Looking up liveries and compiling geometry…');setModel(undefined);
    const timer=setTimeout(()=>{
      if(request.current===id){request.current++;setBusy(false);setStatus('Still indexing. Try again shortly.')}
    },90000);
    try {
      const query={airline:airline.icao,typecode:type};
      let result=await engine.getModelGlb(query);
      if(request.current!==id) return;
      async function validate(source:Model){
        if(source.fam!==fam) throw Error();
        let blob=source.blob;
        if(!blob){
          if(new URL(source.url!).protocol!=='https:') throw Error();
          const response=await fetch(source.url!,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
          if(!response.ok) throw Error();
          blob=await response.blob();
        }
        const header=new DataView(await blob.slice(0,20).arrayBuffer());
        if(header.getUint32(0,true)!==0x46546c67 || header.getUint32(4,true)!==2 ||
           header.getUint32(8,true)!==blob.size || header.getUint32(16,true)!==0x4e4f534a) throw Error();
        return blob;
      }
      let blob:Blob;
      try {blob=await validate(result)}
      catch(error){
        if(result.blob || request.current!==id) throw error;
        setStatus('Cloud model unavailable. Checking other livery sources…');
        result=await engine.getModelGlb({...query,skipCloud:true});
        blob=await validate(result);
      }
      if(request.current===id){setModel({...result,blob});setStatus('')}
    } catch {
      if(request.current===id) setStatus('No usable model returned. Try another type or retry when the catalog is online.');
    } finally {clearTimeout(timer);if(request.current===id)setBusy(false)}
  }
  const button='inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-semibold hover:bg-white/20 disabled:opacity-40';
  return <>
    <button type="button" disabled={disabled} onClick={()=>dialog.current?.showModal()} className="inline-flex items-center gap-1 rounded-full bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/20"><Box size={15}/>LDB</button>
    <dialog ref={dialog} aria-label="FSLS LDB" onClose={reset} className="m-auto max-h-[90dvh] w-[min(94vw,660px)] overflow-auto rounded-3xl border border-slate-700 bg-[#0a1424] p-5 text-slate-100 shadow-2xl backdrop:bg-black/70">
      <div className="mb-4 flex items-center justify-between"><div><h2 className="text-xl font-bold">FSLS <span className="text-cyan-300">LDB</span></h2><p className="text-xs text-slate-400">{airlines.length} airlines · {Object.keys(types).length} type codes</p></div>
        <button type="button" className={button} onClick={()=>dialog.current?.close()}>Close</button></div>
      <input type="search" aria-label="Find airline" value={query} onChange={e=>search(e.target.value)} placeholder="Airline, callsign or hub • WJA142" className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm"/>
      <div className="my-3 grid max-h-32 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
        {!results.length && <p className="text-sm">No airline found. Try an ICAO code.</p>}
        {results.map(a=><button type="button" key={a.icao} aria-pressed={a.icao===airline.icao} className="flex items-center gap-2 rounded-lg p-2 text-left text-sm hover:bg-white/5 aria-pressed:bg-cyan-400/15" onClick={()=>{
          reset();choose(a);setType(Object.keys(types).find(k=>types[k].fam===a.defaultFam)||a.defaultFam)
        }}><span className="size-3 shrink-0 rounded-full ring-1 ring-white/30" style={{background:a.primary}}/>{a.name}<small className="ml-auto text-slate-400">{a.icao}</small></button>)}
      </div>
      <div className="space-y-3 rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-800 to-slate-950 p-4">
        <div className="flex flex-wrap items-center gap-2"><Plane className="text-cyan-300"/><strong>{airline.name}</strong>{airline.icao} · {airline.iata}
          <div className="ml-auto flex overflow-hidden rounded-full">{[airline.primary,airline.secondary,airline.accent].map((c,i)=><span key={i} className="h-4 w-7" title={c} style={{background:c}}/>)}</div></div>
        <select aria-label="Aircraft type" value={type} className="w-full rounded-lg bg-slate-900 p-2 text-sm" onChange={e=>{reset();setType(e.target.value)}}>
          {[true,false].map(match=><optgroup key={String(match)} label={match?'Listed families':'Other families'}>{options.filter(k=>airline.operatedFams.includes(types[k]?.fam||k)===match).map(k=><option key={k} value={k}>{k} · {types[k]?.variantKey || types[k]?.fam || 'Family'}</option>)}</optgroup>)}
        </select>
        <div className="rounded-xl border border-cyan-300/15 bg-slate-950/60 p-3">
          {!pin ? <button type="button" className={button} onClick={()=>{setPin(current);search('')}}>Pin for comparison</button> : <>
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm">Livery comparison</strong>
              <button type="button" className="p-2 text-xs text-cyan-200" onClick={()=>setPin(undefined)}>Clear pin</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[pin,current].map(({airline:a,type:k},i)=><div key={i} className="min-w-0 rounded-lg bg-slate-800 p-2">
                <span className="text-xs font-semibold text-cyan-300">{i?'B · Current':'A · Pinned'}</span>
                <p className="break-words text-sm font-bold">{a.name}</p>
                <p className="text-xs text-slate-300">{a.icao} · {k}</p>
                <p className="mb-2 text-xs text-slate-400">{types[k]?.variantKey || types[k]?.fam || k}</p>
                {[a.primary,a.secondary,a.accent].map((color,j)=>color && <div key={j} className="my-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="h-4 w-6 rounded ring-1 ring-white/20" style={{background:color}}/><code>{color}</code>
                </div>)}
              </div>)}
            </div>
            <div className="mt-3 text-xs text-slate-300" aria-live="polite">
              {!comparing ? 'Choose another airline or aircraft above to compare with '+pin.airline.name+'.' :
                <button type="button" className={button+' text-cyan-200'} disabled={disabled||remaining<=comparePrompt.length} onClick={()=>applySelection('chat',comparePrompt)}><MessageCircle size={15}/>Compare in chat</button>}
              {comparing && remaining<=comparePrompt.length && <p>Shorten the draft to include both selections.</p>}
            </div>
          </>}
        </div>
        <p className="text-xs text-slate-300">{fam} · {airline.operatedFams.includes(fam)?'Listed in LDB':'Outside this airline’s listed families'} · Exact paint and variant may differ.</p>
        {model && <><Aircraft model={model}/><p className="text-xs">{model.label} · {model.source} · {model.fam==='generic' ? 'Generic geometry' : model.variantKey || 'Variant unconfirmed'}</p></>}
        <div className="flex flex-wrap gap-2"><button type="button" className={button} disabled={busy} onClick={load}><Box size={15}/>{busy?'Loading…':'Load 3D model'}</button>
          <button type="button" className={button} onClick={()=>{reset();setModel(engine.conceptJet(airline.icao))}}>Concept jet</button>
          {model && <button type="button" className={button} onClick={()=>download(airline.icao+'-'+(model.variantKey||model.fam)+'.glb',model.blob!)}><Download size={15}/>GLB</button>}</div>
        <p role="status" className="text-xs text-cyan-200">{status || '3D uses online repositories. Check asset licenses before reuse.'}</p>
      </div>
      <div className="mt-4 flex gap-2"><button type="button" className={button} disabled={disabled||remaining<=chat.length} onClick={()=>applySelection('chat',chat)}><MessageCircle size={15}/>Ask in chat</button>
        <button type="button" className={button+' text-cyan-300'} disabled={disabled||remaining<=code.length} onClick={()=>applySelection('code',code)}><Code2 size={15}/>Build with LDB</button></div>
      {remaining<=Math.max(chat.length,code.length) && <p>Shorten your draft to add this selection.</p>}
    </dialog>
  </>
}
