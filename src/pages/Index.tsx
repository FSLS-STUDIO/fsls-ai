import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, LoaderCircle, LockKeyhole, Menu, MessageSquare, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChatReply } from '@/components/ChatReply';
import { ChatSidebar } from '@/components/ChatSidebar';
import { ChatWelcome } from '@/components/ChatWelcome';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { authClient, useAuthSession } from '@/lib/auth-client';
import { chatApi, type ChatSummary, type Conversation, type Message } from '@/lib/chat';

const palette = {
  '--runway': '#2459C4', '--runway-hover': '#19489F', '--ink': '#142443', '--muted-ink': '#52627B',
  '--paper': '#FAF9F6', '--sidebar-surface': '#F2F5F9', '--line': '#DCE3ED', '--ice': '#EAF1FF',
} as CSSProperties;

type User = { id: string; name: string; email: string };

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
  const [accountError, setAccountError] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const historyKey = ['fsls-history', user?.id];
  const conversationKey = (id: string | null) => ['fsls-chat', user?.id, id];

  const history = useQuery({ queryKey: historyKey, queryFn: () => chatApi<ChatSummary[]>('/conversations'), enabled: !!user, retry: false });
  const thread = useQuery({ queryKey: conversationKey(active), queryFn: () => chatApi<Conversation>(`/conversations/${active}`), enabled: !!user && !!active, retry: false });
  const reply = useMutation({
    mutationFn: (message: string) => chatApi<Conversation>('/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: active, message }) }),
    onSuccess: (conversation) => {
      queryClient.setQueryData(conversationKey(conversation.id), conversation);
      setActive(conversation.id);
      setDraft('');
      void queryClient.invalidateQueries({ queryKey: historyKey });
    },
  });
  const messages = thread.data?.messages ?? [];
  const busy = reply.isPending;
  const showThread = !!active || busy;

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [active, thread.data, busy]);

  function openChat(id: string | null) {
    setSidebarOpen(false);
    if (busy) return;
    setActive(id);
    setDraft('');
    reply.reset();
  }

  async function signOut() {
    setSidebarOpen(false);
    setAccountError('');
    try {
      const result = await authClient.signOut({});
      if (result.error) throw new Error();
      queryClient.removeQueries({ queryKey: historyKey });
      queryClient.removeQueries({ queryKey: ['fsls-chat', user?.id] });
    } catch {
      setAccountError('Could not sign out. Please try again.');
    }
  }

  function send(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const message = draft.trim();
    if (!message || !user || busy || (active && !thread.data)) return;
    reply.mutate(message);
  }

  const sidebarProps = {
    user, loading: !!user && history.isPending, failed: history.isError, items: history.data ?? [], active,
    newChat: () => openChat(null), select: openChat, retry: () => { void history.refetch(); }, signOut,
  };

  return (
    <div style={palette} className="flex h-dvh overflow-hidden bg-[var(--paper)] font-sans text-[var(--ink)]">
      <aside className="hidden w-[250px] shrink-0 border-r border-[var(--line)] md:block lg:w-[272px]"><ChatSidebar {...sidebarProps} /></aside>
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="w-[285px] border-[var(--line)] bg-[var(--sidebar-surface)] p-0 text-[var(--ink)]" style={palette}><SheetTitle className="sr-only">Conversations and account</SheetTitle><ChatSidebar {...sidebarProps} /></SheetContent>
      </Sheet>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] bg-white px-4 sm:h-[67px] sm:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button variant="ghost" size="icon" className="size-9 rounded-xl text-[var(--runway)] hover:bg-[var(--ice)] md:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open conversations"><Menu size={21} /></Button>
            <span className="hidden rounded-lg bg-[var(--ice)] p-2 text-[var(--runway)] md:inline-flex"><MessageSquare size={17} /></span>
            <div className="min-w-0"><p className="truncate text-sm font-bold">{thread.data?.title ?? 'FSLS AI Chat'}</p><p className="text-[11px] text-[var(--muted-ink)]">Aviation &amp; company questions</p></div>
          </div>
          {user ? <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-[var(--muted-ink)]"><ShieldCheck size={14} className="text-[var(--runway)]" /> Private chat</span> : !sessionLoading && <Button asChild variant="outline" className="h-9 shrink-0 rounded-xl border-[var(--line)] px-3.5 text-[var(--runway)] hover:bg-[var(--ice)]"><Link to="/auth/sign-in">Sign in</Link></Button>}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {!showThread ? <div className="flex min-h-full items-center"><ChatWelcome choose={(prompt) => { setDraft(prompt); composer.current?.focus(); }} /></div> : <section className="mx-auto w-full max-w-[820px] space-y-6 px-4 py-7 sm:px-8 sm:py-10" aria-label="Conversation">
            {active && thread.isPending && <p role="status" className="text-sm text-[var(--muted-ink)]">Loading conversation…</p>}
            {thread.isError && <div role="alert" className="rounded-xl border border-[var(--line)] bg-white p-4 text-sm">Couldn’t load this conversation. <button onClick={() => { void thread.refetch(); }} className="font-bold text-[var(--runway)] hover:underline">Try again</button></div>}
            {messages.map((message, index) => <ChatBubble key={index} message={message} />)}
            {busy && <><ChatBubble message={{ role: 'user', content: reply.variables }} /><div role="status" className="flex items-center gap-2 pl-11 text-sm font-medium text-[var(--muted-ink)]"><LoaderCircle size={17} className="motion-safe:animate-spin text-[var(--runway)]" /> FSLS AI is thinking…</div></>}
            <div ref={end} />
          </section>}
        </div>

        <footer className="shrink-0 px-4 pb-3 pt-2 sm:px-8 sm:pb-4">
          <div className="mx-auto w-full max-w-[730px]">
            {(reply.error || accountError) && <p role="alert" className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{reply.error?.message ?? accountError}</p>}
            <form onSubmit={send} className="flex items-end gap-2 rounded-[18px] border border-[var(--line)] bg-white p-2 shadow-[0_4px_18px_#16305a0c] focus-within:border-[#8eafea]">
              <Textarea ref={composer} aria-label="Message FSLS AI" rows={1} maxLength={4000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Message FSLS AI…" onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && user) { event.preventDefault(); send(); } }} disabled={busy} className="max-h-24 min-h-10 flex-1 resize-none border-0 bg-transparent px-2 py-[10px] text-[15px] leading-5 shadow-none placeholder:text-[var(--muted-ink)] focus-visible:ring-0 focus-visible:ring-offset-0" />
              {user ? <Button type="submit" size="icon" aria-label="Send message" disabled={!draft.trim() || busy || (!!active && !thread.data)} className="size-10 shrink-0 rounded-xl bg-[var(--runway)] text-white hover:bg-[var(--runway-hover)]"><ArrowUp size={20} /></Button> : !sessionLoading && <Button asChild className="h-10 shrink-0 gap-1.5 rounded-xl bg-[var(--runway)] px-2.5 text-xs text-white hover:bg-[var(--runway-hover)] sm:px-3.5"><Link to="/auth/sign-up"><LockKeyhole size={14} /> Sign up to chat</Link></Button>}
            </form>
            <p className="mx-auto mt-2.5 max-w-[620px] text-center text-[11px] leading-relaxed text-[var(--muted-ink)]">AI can make mistakes. Aircraft answers are general information, not flight or maintenance guidance.</p>
          </div>
        </footer>
      </main>
    </div>
  );
}

function ChatBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user';
  return (
    <article className={`flex gap-3 ${isUser ? 'justify-end' : 'items-start'}`} aria-label={isUser ? 'You' : 'FSLS AI'}>
      {!isUser && <img src="/assets/fsls-mark.svg" alt="" className="mt-1 size-8 shrink-0" />}
      <div className={`min-w-0 max-w-[88%] break-words rounded-[18px] px-4 py-3 text-sm leading-relaxed sm:max-w-[82%] sm:text-[15px] ${isUser ? 'whitespace-pre-wrap rounded-br-md bg-[var(--runway)] text-white' : 'rounded-tl-md border border-[var(--line)] bg-white'}`}>
        {isUser ? message.content : <ChatReply content={message.content} />}
      </div>
    </article>
  );
}
