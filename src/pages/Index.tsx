import { AccountPanel, Usage, useAccount, signalUpdate } from '@/components/Account';
import { useEffect, useRef, useState } from 'react';
import { keepPreviousData,useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, LoaderCircle, Menu } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChatBubble } from '@/components/ChatBubble';
import { ChatComposer } from '@/components/ChatComposer';
import { ChatManageDialog, type ChatAction } from '@/components/ChatManageDialog';
import { ChatSidebar } from '@/components/ChatSidebar';
import { ChatWelcome } from '@/components/ChatWelcome';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { authClient, useAuthSession } from '@/lib/auth-client';
import { prepareChatImage, type DraftImage } from '@/lib/chat-image';
import { isResearchAssistant, chatApi, type ChatSummary, type Conversation, type Mode, type Provider, type Message } from '@/lib/chat';
import '@/components/fsls.css';

type User = { id: string; name: string; email: string };
type Tool = 'chat' | 'web' | 'image' | 'code';
type Outgoing = { temporary?:boolean; recent?:Pick<Message,"role"|"content">[]; requestId:string; deep:boolean; edited?: string; tool: Tool; message: string; mode: Mode; provider: Provider; image?: string };

export default function Index() {
  const { data, isPending } = useAuthSession();
  const user = data?.user.emailVerified ? data.user : undefined;
  return <ChatDesk key={user?.id ?? 'guest'} user={user} sessionLoading={isPending} />;
}

function ChatDesk({ user, sessionLoading }: { user?: User; sessionLoading: boolean }) {
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [active, setActive] = useState<string | null>(()=>new URLSearchParams(location.search).get('chat'));
  const [draft, setDraft] = useState('');
  const [image, setImage] = useState<DraftImage | null>(null);
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [focus, setFocus] = useState(()=>{try{return localStorage.getItem('fsls-sidebar-collapsed')==='true'}catch{return false}});
  const [temporary,setTemporary]=useState(false);
  const [scratch,setScratch]=useState<(Message & {dataUrl?:string})[]>([]);
  const [offset,setOffset]=useState(0);
  const historyEpoch=useRef(0);
  const [older,setOlder]=useState<ChatSummary[]>([]);
  const [search, setSearch] = useState('');
  const [searchTerm,setSearchTerm]=useState('');
  useEffect(()=>{try{localStorage.setItem('fsls-sidebar-collapsed',String(focus))}catch{/* unavailable */}},[focus]);
  useEffect(()=>{const timer=setTimeout(()=>{historyEpoch.current++;setSearchTerm(search.trim().slice(0,120));setOlder([]);setOffset(0)},250);return()=>clearTimeout(timer)},[search]);
  const [query, setQuery] = useState('');
  const [edited, setEdited] = useState<string>();
  const [tool, setTool] = useState<Tool>('chat');
  const [provider, setProvider] = useState<Provider>('auto');
  const [action, setAction] = useState<ChatAction | null>(null);
  const [localError, setLocalError] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const imageTask = useRef(0);
  const dragDepth = useRef(0);
  const account=useAccount(user?.id);
  const a=account.data;
  const [settings,showSettings]=useState(false);
  const [deep,setDeep]=useState(false);
  const blocked=a&&(a.maintenance||a.suspended||(a.used.messages||0)>=a.limits.messages);
  useEffect(()=>{if(a?.prefs.assistant)setProvider(a.prefs.assistant)},[a?.prefs.assistant]);
  const offerDeep=a?.capabilities.some(c=>c.id==='deep'&&c.available&&c.assistants.includes(provider))&&isResearchAssistant(provider);
  const openSettings=()=>{setSidebarOpen(false);showSettings(true)};
  const historyPrefix = ['fsls-history', user?.id];
  const historyKey = [...historyPrefix,searchTerm];
  const conversationKey = (id: string | null) => ['fsls-chat', user?.id, id];

  useEffect(()=>{const listener=(event:StorageEvent)=>{if(event.key==='fsls-update'){void queryClient.invalidateQueries({queryKey:['fsls-history',user?.id]});void queryClient.invalidateQueries({queryKey:['fsls-chat',user?.id]});}};window.addEventListener('storage',listener);return()=>window.removeEventListener('storage',listener)},[queryClient,user?.id]);
  const history = useQuery({ queryKey: historyKey, queryFn: () => chatApi<ChatSummary[]>('/conversations'+(searchTerm?'?q='+encodeURIComponent(searchTerm):'')), enabled: !!user, retry: false,placeholderData:keepPreviousData });
  const thread = useQuery({ queryKey: conversationKey(active), queryFn: () => chatApi<Conversation>(`/conversations/${active}`), enabled: !!user && !!active, retry: false });
  const reply = useMutation({
    onSettled:()=>{void account.refetch();signalUpdate()},
    mutationFn: (outgoing: Outgoing) => chatApi<Conversation & {autoTitle?:boolean;temporary?:boolean;answer?:Message;image?:string;memoryNotice?:string}>('/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: outgoing.temporary?null:active, ...outgoing }) }),
    onSuccess: (conversation,outgoing) => {
      if(conversation.memoryNotice){
        setLocalError(conversation.memoryNotice);
        if(!conversation.id){setDraft('');return}
      }
      if(conversation.temporary && conversation.answer){
        const answer=conversation.answer;
        setScratch(turns=>[...turns,{role:'user',content:outgoing.message,dataUrl:image?.dataUrl},{...answer,dataUrl:conversation.image?'data:image/'+(conversation.image.startsWith('/9j/')?'jpeg':'png')+';base64,'+conversation.image:undefined}]);
        if(answer.canvas)setEdited(undefined);
        setDraft('');setImage(null);return;
      }
      if(conversation.autoTitle){
        void chatApi<{updated:boolean;title?:string}>('/title',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:conversation.id})})
          .then(result=>{
            if(result.title)queryClient.setQueryData<Conversation>(conversationKey(conversation.id), prior=>prior?{...prior,title:result.title!}:prior);
            void queryClient.invalidateQueries({queryKey:historyPrefix});
          }).catch(()=>{});
      }
      queryClient.setQueryData(conversationKey(conversation.id), conversation);
      setActive(conversation.id);
      signalUpdate();
      if (conversation.messages.at(-1)?.canvas) setEdited(undefined);
      setDraft('');
      setImage(null);
      void queryClient.invalidateQueries({ queryKey: historyPrefix });
    },
    onError: () => { if (active) void queryClient.invalidateQueries({ queryKey: conversationKey(active) }); },
  });
  const messages: (Message & {dataUrl?:string})[] = temporary?scratch:thread.data?.messages ?? [];
  const lastCanvas = messages.map(message => !!message.canvas).lastIndexOf(true);
  const endsWithCanvas=lastCanvas>=0&&lastCanvas===messages.length-1;
  useEffect(() => {
    if (endsWithCanvas) setTool('code');
  }, [active,endsWithCanvas]);
  const busy = reply.isPending;

  const canSend = !!user && !blocked && !busy && !processing && !!(draft.trim() || image) && (!active || !!thread.data);
  const matches = messages.map(m => !query || [m.content, ...(m.canvas?.files ?? (m.canvas ? [m.canvas] : [])).flatMap(f => [f.filename, f.source])].some(text => text.toLowerCase().includes(query.trim().toLowerCase())));
  const showThread = !!active || busy || scratch.length>0;

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [active, thread.data, busy]);

  function openChat(id: string | null) {
    setSidebarOpen(false);
    if (busy) return;
    imageTask.current++;
    setProcessing(false);
    setQuery('');
    setActive(id);
    setTemporary(false);setScratch([]);
    setTool('chat');
    setEdited(undefined);
    setDraft('');
    setImage(null);
    setLocalError('');
    reply.reset();
  }

  async function addImage(file: File) {
    if (!user || busy) return;
    const task = ++imageTask.current;
    setProcessing(true);
    setLocalError('');
    reply.reset();
    try {
      const prepared = await prepareChatImage(file);
      if (task === imageTask.current) setImage(prepared);
    } catch (error) {
      if (task === imageTask.current) setLocalError(error instanceof Error ? error.message : 'Could not add this image.');
    } finally {
      if (task === imageTask.current) setProcessing(false);
    }
  }

  async function saveHistory(title: string) {
    if (!action) return;
    const { item, kind } = action;
    if (kind === 'rename') {
      const updated = await chatApi<ChatSummary>(`/conversations/${item.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }) });
      queryClient.setQueryData<ChatSummary[]>(historyKey, (items = []) => items.map((entry) => entry.id === updated.id ? updated : entry));
      queryClient.setQueryData<Conversation>(conversationKey(item.id), (current) => current && { ...current, title: updated.title });
    } else {
      await chatApi(`/conversations/${item.id}`, { method: 'DELETE' });
      if (active === item.id) openChat(null);
      queryClient.removeQueries({ queryKey: conversationKey(item.id) });
      queryClient.setQueryData<ChatSummary[]>(historyKey, (items = []) => items.filter((entry) => entry.id !== item.id));
    }
    void queryClient.invalidateQueries({ queryKey: historyKey });
  }

  async function signOut() {
    setSidebarOpen(false);
    setLocalError('');
    try {
      const result = await authClient.signOut({});
      if (result.error) throw new Error();
      queryClient.removeQueries({ queryKey: historyKey });
      queryClient.removeQueries({ queryKey: ['fsls-chat', user?.id] });
    } catch {
      setLocalError('Could not sign out. Please try again.');
    }
  }

  function send() {
    if (!canSend) return;
    setLocalError('');
    if (tool !== 'chat' && image) { setLocalError('Remove the attachment or switch to Chat to discuss it.'); return; }
    setQuery('');
    const latestCanvas=messages[lastCanvas]?.canvas;
    const scratchEdit=temporary&&latestCanvas&&(provider==='forge'||tool==='code')
      ?'FSLS_PROJECT:'+JSON.stringify(latestCanvas.files||[{filename:latestCanvas.filename,source:latestCanvas.source}]):undefined;
    const recent:Pick<Message,'role'|'content'>[]=[];
    let budget=48000;
    if(temporary)for(const m of scratch.slice(-24).reverse()){
      const content=m.content.slice(0,16000);
      if(content.length>budget)break;
      budget-=content.length;
      recent.unshift({role:m.role,content});
    }
    reply.mutate({ ...(temporary&&{temporary:true,recent}),requestId:crypto.randomUUID(),deep:!!offerDeep&&deep,edited: tool === 'code'||provider==='forge' ? edited??scratchEdit : undefined, tool, message: draft.trim(), mode: 'auto', provider, image: image?.dataUrl.split(',')[1] });
  }

  const sidebarProps = {
    extra:user&&<button disabled={busy} onClick={()=>{openChat(null);setTemporary(true)}} className="w-full rounded-lg px-2 py-1 text-left text-xs hover:bg-[var(--ice)]">Temporary chat</button>,
    more:(offset===0?history.data?.length===50:offset>0)&&!a?.prefs.hideHistory?()=>{const next=offset+50;const epoch=historyEpoch.current;void chatApi<ChatSummary[]>('/conversations?offset='+next+'&q='+encodeURIComponent(searchTerm)).then(rows=>{if(epoch!==historyEpoch.current)return;setOlder(prior=>[...prior,...rows]);setOffset(rows.length===50?next:-1)}).catch(()=>setLocalError('Could not load more conversations.'))}:undefined,
    account:a&&<button aria-label="Daily usage" onClick={openSettings} className="w-full p-2 text-left hover:bg-[var(--ice)] rounded-xl"><Usage a={a} small/><small>{a.prefs.avatar} Account settings</small></button>,
    user:user&&{...user,name:a?.prefs.name||user.name}, loading: !!user && history.isPending, failed: history.isError, items: a?.prefs.hideHistory?[]:[...new Map([...(history.data??[]),...older].map(item=>[item.id,item])).values()], active, search, onSearch: setSearch, busy,
    newChat: () => openChat(null), select: openChat, retry: () => { void history.refetch(); }, signOut,
    manage: (kind: ChatAction['kind'], item: ChatSummary) => { setSidebarOpen(false); setAction({ kind, item }); },
  };

  return (
    <div className={'fsls-theme flex h-dvh overflow-hidden bg-[var(--paper)] font-sans '+(a?.prefs.theme||'dark')+(a?.prefs.compact?' compact':'')}>
      {user&&a&&settings&&<AccountPanel user={user} a={a} close={()=>showSettings(false)}/>}
      <aside className="fsls-sidebar hidden shrink-0 md:block" data-collapsed={focus} inert={focus}><div className="fsls-sidebar-inner"><ChatSidebar {...sidebarProps}/></div></aside>
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className={`fsls-theme ${a?.prefs.theme||"dark"} w-[285px] border-[var(--line)] bg-[var(--sidebar-surface)] p-0`}><SheetTitle className="sr-only">Conversations and account</SheetTitle><SheetDescription className="sr-only">Search and manage your chat history.</SheetDescription><ChatSidebar {...sidebarProps} /></SheetContent>
      </Sheet>
      {action && <ChatManageDialog action={action} close={() => setAction(null)} save={saveHistory} />}
      <main className="relative flex min-w-0 flex-1 flex-col" onDragEnter={(event) => { if (!event.dataTransfer.types.includes('Files')) return; event.preventDefault(); dragDepth.current++; if (user && !busy) setDragging(true); }} onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }} onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); }} onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); dragDepth.current = 0; setDragging(false); if (user && !busy) { if (event.dataTransfer.files.length === 1) void addImage(event.dataTransfer.files[0]); else { reply.reset(); setLocalError('Attach one image per message.'); } } }}>
        <header className="flex h-[62px] shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--sidebar-surface)]/90 px-4 backdrop-blur-xl sm:h-[68px] sm:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button variant="ghost" size="icon" className="size-9 rounded-xl text-[var(--runway)] hover:bg-[var(--ice)] hover:text-[var(--runway)] md:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open conversations"><Menu size={21} /></Button>
            <button type="button" className="hidden rounded-lg p-2 text-slate-300 hover:bg-white/10 md:inline-flex" aria-label="Toggle sidebar" title="Toggle sidebar" aria-expanded={!focus} onClick={() => setFocus(!focus)}><Menu size={18}/></button>
            <div className="min-w-0"><p className="truncate text-sm font-bold">{temporary?'Temporary chat':thread.data?.title ?? 'FSLS AI Model 3'}</p><p className="truncate text-[11px] text-[var(--muted-ink)]">Flight Simulation Live Intelligence Studio</p></div>
          </div>
          {temporary&&<small className="text-[var(--muted-ink)]">Transcript stays in this tab</small>}
          {thread.data && <div className="ml-auto flex items-center gap-2">
            <input type="search" aria-label="Find in chat" placeholder="Find in chat" value={query} onChange={e => setQuery(e.target.value)} className="w-24 rounded-lg border border-white/10 bg-black/20 px-2 py-2 text-xs sm:w-40"/>
            <button className="rounded-lg bg-white/5 px-3 py-2 text-xs text-cyan-200" onClick={() => {
              const transcript = messages.map(m => {
                const files = m.canvas?.files ?? (m.canvas ? [m.canvas] : []);
                return ['## ' + (m.role === 'user' ? 'You' : 'FSLS AI'), m.content, ...files.map(f => '### ' + f.filename + '\n\n' + f.source.split('\n').map(line => '    ' + line).join('\n'))].join('\n\n');
              }).join('\n\n');
              const link = document.createElement('a');
              link.href = URL.createObjectURL(new Blob([transcript], {type:'text/markdown'}));
              link.download = 'fsls-chat.md';
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 30000);
            }}>Export</button>
          </div>}
          {user ? <button type="button" aria-label="Account settings" onClick={openSettings} className="text-xs text-[var(--runway)]" disabled={!a}>{a?.prefs.avatar||"Account"}</button> : !sessionLoading && <Button asChild variant="outline" className="h-9 shrink-0 rounded-xl border-[var(--line)] bg-transparent px-3.5 text-[var(--runway)] hover:bg-[var(--ice)] hover:text-[var(--runway)]"><Link to="/auth/sign-in">Sign in</Link></Button>}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!showThread ? <div className="flex min-h-full items-center"><ChatWelcome choose={(prompt, nextTool) => { setTool(nextTool); setDraft(prompt); composer.current?.focus(); }} /></div> : <section className="mx-auto w-full max-w-[1100px] space-y-7 px-4 py-7 sm:px-8 sm:py-9" aria-label="Conversation">
            {active && thread.isPending && <p role="status" className="text-sm text-[var(--muted-ink)]">Loading conversation…</p>}
            {thread.isError && <div role="alert" className="fsls-glass rounded-xl p-4 text-sm">Couldn’t load this conversation. <button onClick={() => { void thread.refetch(); }} className="font-bold text-[var(--runway)] hover:underline">Try again</button></div>}
            {query && <p role="status" className="text-sm text-slate-400">{matches.filter(Boolean).length} matching messages</p>}
            {messages.map((message, index) => <div key={index} hidden={!matches[index]}><ChatBubble key={`${active}-${index}`} message={message} draftImage={message.dataUrl} busy={busy} onEdit={index === lastCanvas ? setEdited : undefined} /></div>)}
            {busy && <><ChatBubble message={{ role: 'user', content: reply.variables.message }} draftImage={image?.dataUrl} /><div role="status" className="flex items-center gap-2 pl-11 text-sm font-medium text-[var(--muted-ink)]"><LoaderCircle size={17} className="motion-safe:animate-spin text-[var(--runway)]" /> {tool === 'code' ? 'Writing code…' : 'FSLS AI is thinking…'}</div></>}
            <div ref={end} />
          </section>}
        </div>
        {a&&<div className="mx-auto w-full max-w-5xl px-5 py-1">
         {a.announcement&&<p className="text-sm">{a.announcement}</p>}
         {offerDeep&&<label className="text-xs"><input type="checkbox" checked={deep} onChange={e=>setDeep(e.target.checked)}/> Deep research · 2 searches</label>}
         {blocked&&<button className="text-xs" onClick={openSettings}>{a.suspended?"Account suspended":a.maintenance?"Maintenance in progress":"Daily limit reached · View reset time"}</button>}
         {a.status!=='none'&&<span className="text-xs"> · Pro {a.status}</span>}
        </div>}
        {account.isError&&user&&<button className="text-xs" onClick={()=>void account.refetch()}>Usage unavailable · Retry</button>}
        <ChatComposer tool={tool} setTool={setTool} composer={composer} draft={draft} setDraft={setDraft} image={image} setFile={(file) => { void addImage(file); }} clearImage={() => setImage(null)} processing={processing} provider={provider} setProvider={setProvider} user={!!user} sessionLoading={sessionLoading} busy={busy} canSend={canSend} failed={reply.isError && !localError} error={localError || reply.error?.message} send={send} />
        {dragging && <div className="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-[26px] border-2 border-dashed border-cyan-300 bg-[#10243aeF] text-center text-[var(--runway)]"><div><ImagePlus className="mx-auto mb-3" size={34} /><p className="text-xl font-bold">Drop an image to attach it</p><p className="mt-1 text-sm text-[var(--muted-ink)]">JPG, PNG, or WebP</p></div></div>}
      </main>
    </div>
  );
}
