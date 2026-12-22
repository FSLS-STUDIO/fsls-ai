import { ChevronRight, Clock3, LogIn, LogOut, MessageSquare, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { ChatSummary } from '@/lib/chat';
import { FslsBrand } from './FslsBrand';

type Props = {
  account?:React.ReactNode;
  extra?:React.ReactNode;
  more?:()=>void;
  user?: { name: string; email: string };
  loading: boolean;
  failed: boolean;
  items: ChatSummary[];
  active: string | null;
  busy: boolean;
  search: string;
  onSearch: (value: string) => void;
  newChat: () => void;
  select: (id: string) => void;
  retry: () => void;
  signOut: () => void;
  manage: (kind: 'rename' | 'delete', item: ChatSummary) => void;
};

export function ChatSidebar({ account,extra,more,user, loading, failed, items, active, busy, search, onSearch, newChat, select, retry, signOut, manage }: Props) {
  const matches = items.filter((item) => item.title.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--sidebar-surface)] px-4 pb-4 pt-5 text-[var(--ink)]">
      <div className="mb-7 flex items-center gap-3 px-1">
        <span className="grid size-11 place-items-center rounded-xl border border-cyan-300/20 bg-[#101e33]"><FslsBrand className="size-9" /></span>
        <span><span className="block text-lg font-extrabold leading-6 tracking-tight">FSLS <span className="text-[var(--runway)]">AI</span></span><span className="block text-[9px] font-bold uppercase tracking-[.12em] text-[var(--muted-ink)]">Flight Sim Live Intelligence Studio</span></span>
      </div>
      <Button onClick={newChat} disabled={busy} className="h-11 w-full justify-start gap-2.5 rounded-xl border border-cyan-300/25 bg-cyan-400/10 px-3.5 font-semibold text-[var(--runway)] hover:bg-cyan-400/20"><Plus size={18} /> New conversation</Button>
      {user && <label className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3 text-[var(--muted-ink)] focus-within:border-cyan-400/60"><Search size={15} className="shrink-0" /><input type="search" aria-label="Search conversations" placeholder="Search chats…" value={search} onChange={(event) => onSearch(event.target.value)} className="h-9 min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted-ink)]" /></label>}
      <div className="mb-3 mt-7 flex items-center gap-2 px-1 text-[10px] font-bold uppercase tracking-[.16em] text-[var(--muted-ink)]"><Clock3 size={14} /> Recent chats</div>
      <nav aria-label="Recent chats" className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {failed ? <button onClick={retry} className="px-1 text-left text-xs font-semibold text-[var(--runway)] hover:underline">Couldn’t load history. Retry</button> : loading ? <p className="px-1 text-xs text-[var(--muted-ink)]">Loading conversations…</p> : matches.length ? matches.map((item) => (
          <div key={item.id} className={`group flex min-w-0 items-center rounded-xl border ${active === item.id ? 'border-cyan-300/20 bg-[var(--ice)] text-[var(--runway)]' : 'border-transparent text-[var(--muted-ink)] hover:bg-[var(--field)]'}`}>
            <button type="button" aria-current={active === item.id ? 'page' : undefined} title={item.title} disabled={busy} onClick={() => select(item.id)} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left text-sm"><MessageSquare size={15} className="shrink-0" /><span className="truncate">{item.title}</span></button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><button type="button" aria-label={`Options for ${item.title}`} disabled={busy} className="mr-1 grid size-8 shrink-0 place-items-center rounded-lg text-[var(--muted-ink)] hover:bg-white/10"><MoreHorizontal size={17} /></button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="fsls-theme border-[var(--line)] bg-[var(--field)] text-[var(--ink)]">
                <DropdownMenuItem className="gap-2 focus:bg-[var(--ice)] focus:text-[var(--ink)]" onSelect={() => manage('rename', item)}><Pencil size={14} /> Rename</DropdownMenuItem>
                <DropdownMenuItem className="gap-2 text-rose-300 focus:bg-rose-400/10 focus:text-rose-200" onSelect={() => manage('delete', item)}><Trash2 size={14} /> Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )) : <div className="flex gap-2.5 rounded-xl border border-dashed border-[var(--line)] p-3 text-xs leading-5 text-[var(--muted-ink)]"><MessageSquare size={16} className="mt-0.5 shrink-0 text-[var(--runway)]" /><span>{search.trim() ? 'No chats match your search.' : user ? 'Your conversations will show up here.' : 'Sign in to see your conversations here.'}</span></div>}
      {more&&<button className="p-2 text-xs text-[var(--runway)]" onClick={more}>Load more conversations</button>}</nav>
      <div className="mt-4 border-t border-[var(--line)] pt-3">
        {extra}{account}{user ? <button type="button" onClick={signOut} disabled={busy} aria-label="Sign out" title="Sign out" className="flex w-full items-center gap-2.5 rounded-xl p-2 text-left hover:bg-[var(--ice)]"><span className="grid size-9 shrink-0 place-items-center rounded-xl border border-cyan-300/20 bg-cyan-400/10 text-xs font-bold text-[var(--runway)]">{(user.name || user.email).slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{user.name || user.email}</span><span className="block text-[11px] text-[var(--muted-ink)]">Sign out</span></span><LogOut size={16} className="shrink-0 text-[var(--muted-ink)]" /></button> : <Link to="/auth/sign-in" className="flex items-center gap-2.5 rounded-xl p-2.5 text-sm font-semibold hover:bg-[var(--ice)]"><LogIn size={17} className="text-[var(--runway)]" /> Sign in to your account<ChevronRight size={15} className="ml-auto shrink-0" /></Link>}
      </div>
    </div>
  );
}
