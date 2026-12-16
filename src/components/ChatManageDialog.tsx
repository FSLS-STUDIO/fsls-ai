import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { ChatSummary } from '@/lib/chat';

export type ChatAction = { kind: 'rename' | 'delete'; item: ChatSummary };

export function ChatManageDialog({ action, close, save }: { action: ChatAction; close: () => void; save: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState(action.item.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const renaming = action.kind === 'rename';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await save(title.trim());
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this conversation.');
      setBusy(false);
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
    <DialogContent className="fsls-theme w-[calc(100%-2rem)] rounded-2xl border-[var(--line)] bg-[var(--field)] sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{renaming ? 'Rename conversation' : 'Delete conversation?'}</DialogTitle>
        <DialogDescription className="text-[var(--muted-ink)]">{renaming ? 'Choose a title that makes this chat easy to find.' : 'This permanently removes the conversation and its saved images.'}</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        {renaming && <label className="block space-y-2 text-sm font-semibold">Conversation title<Input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} required className="rounded-xl border-[var(--line)] bg-[var(--paper)] focus-visible:ring-cyan-300" /></label>}
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <DialogFooter>
          <Button type="button" disabled={busy} variant="outline" className="rounded-xl border-[var(--line)] bg-transparent hover:bg-[var(--ice)] hover:text-white" onClick={close}>Cancel</Button>
          <Button disabled={busy || (renaming && !title.trim())} className={`rounded-xl font-bold ${renaming ? 'bg-[var(--runway)] text-[#082233] hover:bg-[var(--runway-hover)]' : 'bg-rose-500 text-[#15090e] hover:bg-rose-400'}`}>{busy ? 'Saving…' : renaming ? 'Save title' : 'Delete conversation'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
