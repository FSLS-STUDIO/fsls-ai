import { AccountPanel, Usage, useAccount, signalUpdate } from '@/components/Account';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { isResearchAssistant, chatApi, type ChatSummary, type Conversation, type Mode, type Provider } from '@/lib/chat';
import '@/components/fsls.css';

type User = { id: string; name: string; email: string };
type Tool = 'chat' | 'web' | 'image' | 'code';
type Outgoing = { requestId:string; deep:boolean; edited?: string; tool: Tool; message: string; mode: Mode; provider: Provider; image?: string };

export default function Index() {
  const { data, isPending } = useAuthSession();
  const user = data?.user.emailVerified ? data.user : undefined;
  return <ChatDesk key={user?.id ?? 'guest'} user={user} sessionLoading={isPending} />;
}

function ChatDesk({ user, sessionLoading }: { user?: User; sessionLoading: boolean }) {
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [image, setImage] = useState<DraftImage | null>(null);
  const [processing, setProcessing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [focus, setFocus] = useState(false);
  const [query, setQuery] = useState('');
  const [edited, setEdited] = useState<string>();
  const [tool, setTool] = useState<Tool>('chat');
  const [provider, setProvider] = useState<Provider>('auto');
  const [search, setSearch] = useState('');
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
  const historyKey = ['fsls-history', user?.id];
  const conversationKey = (id: string | null) => ['fsls-chat', user?.id, id];

  const history = useQuery({ queryKey: historyKey, queryFn: () => chatApi<ChatSummary[]>('/conversations'), enabled: !!user, retry: false });
  const thread = useQuery({ queryKey: conversationKey(active), queryFn: () => chatApi<Conversation>(`/conversations/${active}`), enabled: !!user && !!active, retry: false });
  const reply = useMutation({
    onSettled:()=>{void account.refetch();signalUpdate()},
    mutationFn: (outgoing: Outgoing) => chatApi<Conversation>('/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: active, ...outgoing }) }),
    onSuccess: (conversation) => {
      queryClient.setQueryData(conversationKey(conversation.id), conversation);
      setActive(conversation.id);
      if (conversation.messages.at(-1)?.canvas) setEdited(undefined);
      setDraft('');
      setImage(null);
      void queryClient.invalidateQueries({ queryKey: historyKey });
    },
    onError: () => { if (active) void queryClient.invalidateQueries({ queryKey: conversationKey(active) }); },
  });
  const messages = thread.data?.messages ?? [];
  const lastCanvas = messages.map(message => !!message.canvas).lastIndexOf(true);
  useEffect(() => {
    if (lastCanvas >= 0 && messages.at(-1)?.canvas) setTool('code');
  }, [active, lastCanvas]);
  const busy = reply.isPending;
  const canSend = !!user && !blocked && !busy && !processing && !!(draft.trim() || image) && (!active || !!thread.data);
  const matches = messages.map(m => !query || [m.content, ...(m.canvas?.files ?? (m.canvas ? [m.canvas] : [])).flatMap(f => [f.filename, f.source])].some(text => text.toLowerCase().includes(query.trim().toLowerCase())));
  const showThread = !!active || busy;

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [active, thread.data, busy]);

  function openChat(id: string | null) {
    setSidebarOpen(false);
    if (busy) return;
    imageTask.current++;
    setProcessing(false);
    setQuery('');
    setActive(id);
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
    reply.mutate({ requestId:crypto.randomUUID(),deep:!!offerDeep&&deep,edited: tool === 'code'||provider==='forge' ? edited : undefined, tool, message: draft.trim(), mode: 'auto', provider, image: image?.dataUrl.split(',')[1] });
  }

  const sidebarProps = {
    account:a&&<button aria-label="Account menu" onClick={openSettings} className="w-full p-2 text-left hover:bg-[var(--ice)] rounded-xl"><Usage a={a} small/><small>{a.prefs.avatar} Account settings</small></button>,
    user:user&&{...user,name:a?.prefs.name||user.name}, loading: !!user && history.isPending, failed: history.isError, items: a?.prefs.hideHistory?[]:history.data ?? [], active, search, onSearch: setSearch, busy,
    newChat: () => openChat(null), select: openChat, retry: () => { void history.refetch(); }, signOut,
    manage: (kind: ChatAction['kind'], item: ChatSummary) => { setSidebarOpen(false); setAction({ kind, item }); },
  };

  return (
    <div className={'fsls-theme flex h-dvh overflow-hidden bg-[var(--paper)] font-sans '+(a?.prefs.theme||'dark')+(a?.prefs.compact?' compact':'')}>
      {user&&a&&settings&&<AccountPanel user={user} a={a} close={()=>showSettings(false)}/>}
      {!focus && <aside className="hidden w-[242px] shrink-0 border-r border-[var(--line)] md:block lg:w-[266px]"><ChatSidebar {...sidebarProps} /></aside>}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="fsls-theme w-[285px] border-[var(--line)] bg-[var(--sidebar-surface)] p-0"><SheetTitle className="sr-only">Conversations and account</SheetTitle><SheetDescription className="sr-only">Search and manage your chat history.</SheetDescription><ChatSidebar {...sidebarProps} /></SheetContent>
      </Sheet>
      {action && <ChatManageDialog action={action} close={() => setAction(null)} save={saveHistory} />}
      <main className="relative flex min-w-0 flex-1 flex-col" onDragEnter={(event) => { if (!event.dataTransfer.types.includes('Files')) return; event.preventDefault(); dragDepth.current++; if (user && !busy) setDragging(true); }} onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }} onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); }} onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); dragDepth.current = 0; setDragging(false); if (user && !busy) { if (event.dataTransfer.files.length === 1) void addImage(event.dataTransfer.files[0]); else { reply.reset(); setLocalError('Attach one image per message.'); } } }}>
        <header className="flex h-[62px] shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] bg-[var(--sidebar-surface)]/90 px-4 backdrop-blur-xl sm:h-[68px] sm:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button variant="ghost" size="icon" className="size-9 rounded-xl text-[var(--runway)] hover:bg-[var(--ice)] hover:text-[var(--runway)] md:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open conversations"><Menu size={21} /></Button>
            <button type="button" className="hidden rounded-lg p-2 text-slate-300 hover:bg-white/10 md:inline-flex" aria-label="Toggle sidebar" title="Toggle sidebar" onClick={() => setFocus(!focus)}><Menu size={18}/></button>
            <div className="min-w-0"><p className="truncate text-sm font-bold">{thread.data?.title ?? 'FSLS AI 2'}</p><p className="truncate text-[11px] text-[var(--muted-ink)]">Flight Simulation Live Intelligence Studio</p></div>
          </div>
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
            {messages.map((message, index) => <div key={index} hidden={!matches[index]}><ChatBubble key={`${active}-${index}`} message={message} busy={busy} onEdit={index === lastCanvas ? setEdited : undefined} /></div>)}
            {busy && <><ChatBubble message={{ role: 'user', content: reply.variables.message }} draftImage={image?.dataUrl} /><div role="status" className="flex items-center gap-2 pl-11 text-sm font-medium text-[var(--muted-ink)]"><LoaderCircle size={17} className="motion-safe:animate-spin text-[var(--runway)]" /> {tool === 'code' ? 'Writing code…' : 'FSLS AI is thinking…'}</div></>}
            <div ref={end} />
          </section>}
        </div>
        {a&&<div className="mx-auto w-full max-w-5xl px-5 py-1">
         {a.announcement&&<p className="text-sm">{a.announcement}</p>}
         <div className="flex gap-4 items-center"><button className="flex-1 text-left" onClick={openSettings} aria-label="Daily usage"><Usage a={a} small/></button>
         {offerDeep&&<label className="text-xs"><input type="checkbox" checked={deep} onChange={e=>setDeep(e.target.checked)}/> Deep research · 2 searches</label>}</div>
         <button className="text-xs text-[var(--muted-ink)]" onClick={openSettings}>{a.suspended?'Account suspended':a.maintenance?'Maintenance in progress':blocked?'Limit reached · View plans · ':''}{Math.max(0,a.limits.messages-(a.used.messages||0))} remaining · {a.limits.messages?Math.min(100,Math.round(100*(a.used.messages||0)/a.limits.messages)):100}% used · Resets {new Date(a.nextReset).toLocaleString()}</button>
         {a.status!=='none'&&<span className="text-xs"> · Pro {a.status}</span>}
        </div>}
        {account.isError&&user&&<button className="text-xs" onClick={()=>void account.refetch()}>Usage unavailable · Retry</button>}
        <ChatComposer tool={tool} setTool={setTool} composer={composer} draft={draft} setDraft={setDraft} image={image} setFile={(file) => { void addImage(file); }} clearImage={() => setImage(null)} processing={processing} provider={provider} setProvider={setProvider} user={!!user} sessionLoading={sessionLoading} busy={busy} canSend={canSend} failed={reply.isError && !localError} error={localError || reply.error?.message} send={send} />
        {dragging && <div className="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-[26px] border-2 border-dashed border-cyan-300 bg-[#10243aeF] text-center text-[var(--runway)]"><div><ImagePlus className="mx-auto mb-3" size={34} /><p className="text-xl font-bold">Drop an image to attach it</p><p className="mt-1 text-sm text-[var(--muted-ink)]">JPG, PNG, or WebP</p></div></div>}
      </main>
    </div>
  );
}
