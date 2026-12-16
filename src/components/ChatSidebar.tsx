import { ChevronRight, Clock3, LogIn, LogOut, MessageSquare, Plane, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { ChatSummary } from '@/lib/chat';

type Props = {
  user?: { name: string; email: string };
  loading: boolean;
  failed: boolean;
  items: ChatSummary[];
  active: string | null;
  newChat: () => void;
  select: (id: string) => void;
  retry: () => void;
  signOut: () => void;
};

export function ChatSidebar({ user, loading, failed, items, active, newChat, select, retry, signOut }: Props) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--sidebar-surface)] px-5 pb-5 pt-6 text-[var(--ink)]">
      <button type="button" onClick={newChat} className="mb-8 flex w-fit items-center gap-3 rounded-xl text-left">
        <img src="/assets/fsls-mark.svg" alt="" className="size-10" />
        <span><span className="block text-xl font-extrabold leading-6 tracking-tight">FSLS AI</span><span className="block text-[10px] font-bold tracking-[.17em] text-[var(--muted-ink)]">AVIATION ASSISTANT</span></span>
      </button>
      <Button onClick={newChat} className="h-11 w-full justify-start gap-2.5 rounded-xl bg-[var(--runway)] px-3.5 font-semibold text-white shadow-[0_4px_10px_#2459c429] hover:bg-[var(--runway-hover)]"><Plus size={18} /> New conversation</Button>
      <div className="mb-4 mt-8 flex items-center gap-2 px-1 text-[11px] font-bold uppercase tracking-[.13em] text-[var(--muted-ink)]"><Clock3 size={14} /> Recent chats</div>
      <nav aria-label="Recent chats" className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {failed ? <button onClick={retry} className="px-1 text-left text-xs font-semibold text-[var(--runway)] hover:underline">Couldn’t load history. Retry</button> : loading ? <p className="px-1 text-xs text-[var(--muted-ink)]">Loading conversations…</p> : items.length ? items.map((item) => (
          <button key={item.id} type="button" aria-current={active === item.id ? 'page' : undefined} title={item.title} onClick={() => select(item.id)} className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-[var(--ice)] ${active === item.id ? 'bg-[var(--ice)] font-semibold text-[var(--runway)]' : 'text-[var(--muted-ink)]'}`}><MessageSquare size={15} className="shrink-0" /><span className="truncate">{item.title}</span></button>
        )) : <div className="flex gap-2.5 rounded-xl border border-dashed border-[var(--line)] p-3 text-xs leading-5 text-[var(--muted-ink)]"><MessageSquare size={16} className="mt-0.5 shrink-0 text-[var(--runway)]" /><span>{user ? 'Your conversations will show up here.' : 'Sign in to see your conversations here.'}</span></div>}
      </nav>
      <div className="relative mt-4 overflow-hidden rounded-2xl bg-[#173568] p-4 text-white">
        <svg className="pointer-events-none absolute -right-7 -top-7 size-36 text-[#7499df]/25" viewBox="0 0 140 140" fill="none" aria-hidden="true"><circle cx="95" cy="44" r="28" stroke="currentColor"/><circle cx="95" cy="44" r="43" stroke="currentColor"/><circle cx="95" cy="44" r="59" stroke="currentColor"/><circle cx="95" cy="44" r="75" stroke="currentColor"/></svg>
        <Plane size={18} className="mb-2 text-[#b9d4ff]" /><p className="relative text-sm font-bold">Built for the curious.</p><p className="relative mt-1 text-xs leading-5 text-[#d4e2fa]">From the hangar to the horizon.</p>
      </div>
      <div className="mt-5 border-t border-[var(--line)] pt-4">
        {user ? <button type="button" onClick={signOut} title="Sign out" className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left hover:bg-[var(--ice)]"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--ice)] text-xs font-bold text-[var(--runway)]">{(user.name || user.email).slice(0, 1).toUpperCase()}</span><span className="flex-1 truncate text-sm font-semibold">{user.name || user.email}</span><LogOut aria-label="Sign out" size={16} className="shrink-0 text-[var(--muted-ink)]" /></button> : <Link to="/auth/sign-in" className="flex items-center gap-2.5 rounded-xl p-2.5 text-sm font-semibold hover:bg-[var(--ice)]"><LogIn size={17} className="text-[var(--runway)]" /> Sign in to your account<ChevronRight size={15} className="ml-auto shrink-0" /></Link>}
      </div>
    </div>
  );
}
