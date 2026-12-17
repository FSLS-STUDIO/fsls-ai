import { useState } from 'react';
import { Check, Code2, Copy } from 'lucide-react';
import { isResearchAssistant, providerNames, type Message } from '@/lib/chat';
import { CodeCanvas } from './CodeCanvas';
import { ChatReply } from './ChatReply';
import { ChatEmbeds } from './ChatEmbeds';
import { FslsBrand } from './FslsBrand';

export function ChatBubble({ message, draftImage, onEdit, busy }: { onEdit?: (source: string) => void; busy?: boolean; message: Message; draftImage?: string }) {
  const [copyStatus, setCopyStatus] = useState('');
  const hasEmbeds = !!(message.cards?.length || message.photos?.length);
  const isUser = message.role === 'user';
  const forge = message.provider === 'forge';
  const specialized = forge || (!!message.provider && isResearchAssistant(message.provider));
  const image = draftImage ?? (message.imageId ? `/api/images/${message.imageId}` : undefined);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Could not copy');
    }
  }

  return (
    <article className={`flex gap-3 ${isUser ? 'justify-end' : 'items-start'}`} aria-label={isUser ? 'You' : 'FSLS AI'}>
      {!isUser && <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-cyan-300/20 bg-[var(--ice)]">{forge ? <Code2 size={18} className="text-amber-300"/> : <FslsBrand className="size-7" />}</span>}
      <div className={`min-w-0 ${message.canvas ? 'w-full' : 'max-w-[90%] sm:max-w-[85%]'} ${hasEmbeds || message.canvas ? 'w-full' : ''}`}>
        {!isUser && <div className="mb-1.5 pl-0.5 text-xs font-bold text-[var(--ink)]">{specialized && message.provider ? providerNames[message.provider] : 'FSLS AI'} {message.generation && specialized && <span className="ml-1.5 text-[11px] font-medium text-[var(--muted-ink)]">· {message.generation.provider === 'llama' ? 'Llama' : providerNames[message.generation.provider]} · {message.generation.model}</span>} {message.provider && !specialized && <span className="ml-1.5 text-[11px] font-medium text-[var(--muted-ink)]">· {providerNames[message.provider]}</span>} {message.level && <span className="ml-1.5 rounded border border-cyan-300/20 bg-cyan-400/10 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[var(--runway)]">{message.level}</span>}</div>}
        <div className={`break-words rounded-[18px] border px-4 py-3 text-sm leading-relaxed sm:text-[15px] ${isUser ? 'whitespace-pre-wrap rounded-br-md border-[#315171] bg-[#173452] text-[var(--ink)]' : 'fsls-glass rounded-tl-md'}`}>
          {image && <img src={image} alt={isUser ? "Attached image" : "AI-generated image"} className={`max-h-72 rounded-xl border border-[var(--line)] object-contain ${message.content ? 'mb-2.5' : ''}`} />}
          {isUser ? message.content : <ChatReply content={message.content} />}
        </div>
        {message.canvas && <CodeCanvas file={message.canvas} onEdit={onEdit} busy={busy} />}
        {hasEmbeds && <div className="mt-3"><ChatEmbeds cards={message.cards} photos={message.photos} /></div>}
        {!isUser && <div className="mt-1.5 flex items-center gap-2"><button type="button" aria-label="Copy reply" title="Copy reply" onClick={copy} className="grid size-8 place-items-center rounded-lg text-[var(--muted-ink)] hover:bg-[var(--ice)] hover:text-[var(--runway)]">{copyStatus === 'Copied' ? <Check size={15} /> : <Copy size={15} />}</button><span role="status" className="text-xs text-[var(--muted-ink)]">{copyStatus}</span></div>}
      </div>
    </article>
  );
}

