import { LdbBrowser } from './LdbBrowser';
import { useEffect, useRef, type RefObject } from 'react';
import { Code2, Globe, MessageCircle, Palette, ArrowUp, ChevronDown, Cpu, Gauge, ImagePlus, LoaderCircle, LockKeyhole, RotateCcw, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { DraftImage } from '@/lib/chat-image';
import { isResearchAssistant, researchAssistants, providerNames, type Mode, type Provider } from '@/lib/chat';

const descriptions: Record<Mode, string> = {
  auto: 'Picks a level based on your question', low: 'Fast and efficient', medium: 'Balanced speed and detail', high: 'More depth for complex questions',
};

type Props = {
  composer: RefObject<HTMLTextAreaElement>;
  draft: string;
  setDraft: (draft: string) => void;
  image: DraftImage | null;
  setFile: (file: File) => void;
  clearImage: () => void;
  processing: boolean;
  mode: Mode;
  setMode: (mode: Mode) => void;
  tool: 'chat' | 'web' | 'image' | 'code';
  setTool: (tool: 'chat' | 'web' | 'image' | 'code') => void;
  provider: Provider;
  setProvider: (provider: Provider) => void;
  user: boolean;
  sessionLoading: boolean;
  busy: boolean;
  canSend: boolean;
  failed: boolean;
  error?: string;
  send: () => void;
};

export function ChatComposer({ composer, draft, setDraft, image, setFile, clearImage, processing, tool, setTool, mode, setMode, provider, setProvider, user, sessionLoading, busy, canSend, failed, error, send }: Props) {
  useEffect(() => {
    if (provider === 'forge' && ((tool !== 'chat' && tool !== 'code') || image)) setProvider('auto');
    if (isResearchAssistant(provider) && ((tool !== 'chat' && tool !== 'web') || image)) setProvider('auto');
    if (provider === 'claude' && (tool === 'web' || tool === 'image')) setProvider('auto');
  }, [provider, tool, image, setProvider]);
  const input = useRef<HTMLInputElement>(null);
  return (
    <footer className="shrink-0 px-4 pb-3 pt-2 sm:px-8 sm:pb-4">
      <div className="mx-auto w-full max-w-[980px]">
        {error && <div role="alert" className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-400/30 bg-[#301e32] px-3 py-2 text-sm text-rose-200"><p>{error}</p>{failed && <button type="button" disabled={!canSend} onClick={send} className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold hover:bg-white/20 disabled:opacity-50"><RotateCcw size={14} /> Retry send</button>}</div>}
        <form onSubmit={(event) => { event.preventDefault(); send(); }} className="fsls-glass rounded-[24px] p-3 shadow-[0_8px_36px_#0006] focus-within:border-cyan-300/45">
          {image && <div className="mb-1.5 ml-2 mt-1 inline-flex max-w-full items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-1.5 pr-2"><img src={image.dataUrl} alt="Image preview" className="size-11 shrink-0 rounded-lg object-cover" /><span className="min-w-0 max-w-[180px] truncate text-xs">{image.name}</span><button type="button" onClick={clearImage} disabled={busy} aria-label="Remove image" className="grid size-7 shrink-0 place-items-center rounded-md text-[var(--muted-ink)] hover:bg-[var(--ice)] disabled:opacity-50"><X size={15} /></button></div>}
          {user && <div role="group" aria-label="Chat mode" className="mb-2 flex flex-wrap gap-1">
            {([
              ['chat', 'Chat', MessageCircle], ['code', 'Code', Code2], ['web', 'Web search', Globe], ['image', 'Image', Palette]
            ] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={id === tool} disabled={busy || processing || (!!image && id !== 'chat')}
                onClick={() => { if (provider === 'claude' && (id === 'web' || id === 'image')) setProvider('auto'); setTool(id); composer.current?.focus(); }}
                className="flex shrink-0 items-center gap-1 rounded-full px-1.5 py-2 text-xs font-semibold text-slate-400 hover:bg-white/5 aria-pressed:bg-cyan-300/15 aria-pressed:text-cyan-200 disabled:opacity-50 sm:px-3">
                <Icon size={14}/>{label}
              </button>
            ))}
              <LdbBrowser disabled={busy || processing || !!image} insert={(mode, text) => {
                setTool(mode);
                setDraft([draft.trim(), text].filter(Boolean).join('\n'));
                composer.current?.focus();
              }} remaining={4000 - draft.length}/>
          </div>}
          <Textarea ref={composer} aria-label="Message FSLS AI" rows={1} maxLength={4000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={tool === 'code' ? 'Describe your software, ask for a review or revise the project…' : tool === 'web' ? 'What should I look up?' : tool === 'image' ? 'Describe an image, style and setting…' : 'Message FSLS AI…'} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && user) { event.preventDefault(); send(); } }} disabled={busy} className="max-h-48 min-h-12 resize-none border-0 bg-transparent px-2 py-2 text-[15px] leading-5 shadow-none placeholder:text-[var(--muted-ink)] focus-visible:ring-0 focus-visible:ring-offset-0" />
          <div className="flex flex-wrap items-center gap-2 px-0.5">
            {user && tool === 'chat' && <><input ref={input} aria-label="Upload image" type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) setFile(file); event.currentTarget.value = ''; }} /><button type="button" disabled={busy || processing} onClick={() => input.current?.click()} aria-label="Attach image" title="Attach JPG, PNG, or WebP" className="grid size-9 shrink-0 place-items-center rounded-lg border border-[var(--line)] text-[var(--runway)] hover:bg-[var(--ice)] disabled:opacity-60">{processing ? <LoaderCircle size={17} className="motion-safe:animate-spin" /> : <ImagePlus size={17} />}</button></>}
            {user && <div className="relative flex items-center text-[var(--muted-ink)]" title="Auto uses Gemini for routine code and prefers Claude for deep reasoning when configured.">
              <Cpu size={14} className="pointer-events-none absolute left-2.5" />
              <select aria-label="AI provider" value={provider} onChange={(event) => setProvider(event.target.value as Provider)} disabled={busy} className="h-9 appearance-none rounded-lg border border-[var(--line)] bg-[var(--paper)] pl-8 pr-6 text-xs font-semibold text-[var(--ink)] focus-visible:outline-cyan-300">
                <option value="auto">Auto provider</option><option value="openai">{tool === 'code' ? 'Codex' : 'ChatGPT'}</option><option value="gemini">Gemini</option>
                {(tool === 'code' || tool === 'chat') && <option value="claude">Claude Sonnet 5.5</option>}
                {(tool === 'chat' || tool === 'web') && !image && researchAssistants.map(id => <option key={id} value={id}>{providerNames[id]}</option>)}
                {(tool === 'chat' || tool === 'code') && !image && <option value="forge">FSLS FORGE 1</option>}
              </select>
              <ChevronDown size={12} className="pointer-events-none absolute right-2" />
            </div>}
            <div className="relative flex items-center text-[var(--muted-ink)]" title={descriptions[mode]}>
              <Gauge size={15} className="pointer-events-none absolute left-2.5" />
              <select aria-label="AI model level" value={mode} onChange={(event) => setMode(event.target.value as Mode)} disabled={busy} className="h-9 appearance-none rounded-lg border border-[var(--line)] bg-[var(--paper)] pl-8 pr-7 text-xs font-semibold text-[var(--ink)] focus-visible:outline-cyan-300">
                <option value="auto">Auto level</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High · Deep reasoning</option>
              </select>
              <ChevronDown size={13} className="pointer-events-none absolute right-2" />
            </div>
            <span className="hidden truncate text-[11px] text-[var(--muted-ink)] sm:inline">{provider === 'forge' ? 'Software engineering · Multi-file canvas' : isResearchAssistant(provider) ? {aeris:'Aviation expertise and cited research',radar:'Flight data and aircraft identification',vector:'Flight simulation and virtual aircraft',atlas:'Aerospace engineering and research'}[provider] : provider === 'claude' ? (mode === 'high' ? 'Claude · Deep reasoning' : 'Claude · Select High for deep reasoning') : tool === 'code' && provider === 'auto' ? 'Gemini for routine code · Claude preferred on High' : descriptions[mode]}</span>
            <div className="ml-auto">
              {user ? <Button type="submit" size="icon" aria-label="Send message" disabled={!canSend} className="size-9 rounded-lg bg-[var(--runway)] text-[#082233] hover:bg-[var(--runway-hover)]"><ArrowUp size={19} /></Button> : !sessionLoading && <Button asChild className="h-9 gap-1.5 rounded-lg bg-[var(--runway)] px-2.5 text-xs font-bold text-[#082233] hover:bg-[var(--runway-hover)] sm:px-3.5"><Link to="/auth/sign-up"><LockKeyhole size={14} /> Sign up to chat</Link></Button>}
            </div>
          </div>
        </form>
        <p className="mx-auto mt-2.5 max-w-[620px] text-center text-[11px] leading-relaxed text-[var(--muted-ink)]">AI can make mistakes. Aircraft answers are general information, not flight or maintenance guidance.</p>
      </div>
    </footer>
  );
}
