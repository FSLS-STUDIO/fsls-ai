import { useState } from 'react';
import type { Message } from '@/lib/chat';

type Props = {
  file: NonNullable<Message['canvas']>;
  onEdit?: (source: string) => void;
  busy?: boolean;
};

export function CodeCanvas({ file, onEdit, busy }: Props) {
  const [source, setSource] = useState(file.source);
  const [preview, setPreview] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [copyLabel, setCopyLabel] = useState('Copy');
  const web = /\.html?$/i.test(file.filename);
  const policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; form-action 'none'; base-uri 'none';\">";

  function change(value: string) {
    setSource(value);
    onEdit?.(value);
    setCopyLabel('Copy');
    setPreview('');
  }

  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }));
    link.download = file.filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      setCopyLabel('Copied');
    } catch {
      setCopyLabel('Select and copy manually');
    }
  }

  return (
    <section aria-label="Code canvas" className="mt-3 w-full overflow-hidden rounded-xl border border-cyan-300/25 bg-[#080f1e]">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 p-3 text-xs text-cyan-200 [&_button]:rounded-md [&_button]:bg-white/5 [&_button]:px-2 [&_button]:py-2 [&_button:hover]:bg-white/15">
        <strong className="mr-auto break-all font-mono">{file.filename}</strong>
        {web && <button type="button" onClick={() => setPreview(preview ? '' : policy + source)}>{preview ? 'Edit code' : 'Preview'}</button>}
        <button type="button" onClick={copy}>{copyLabel}</button>
        <button type="button" onClick={download}>Download</button>
        <button type="button" onClick={() => setExpanded(!expanded)}>{expanded ? 'Collapse' : 'Expand'}</button>
        {source !== file.source && <button type="button" disabled={busy} onClick={() => change(file.source)}>Reset edits</button>}
      </header>
      {preview ? <iframe title="Sandboxed web preview" sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={preview} className="block w-full bg-white" style={{ height: expanded ? '70vh' : '22rem' }} />
        : <textarea aria-label="Source code" readOnly={busy} spellCheck={false} maxLength={80000} wrap="off" value={source} onChange={event => change(event.target.value)} className="block w-full resize-y bg-transparent p-4 font-mono text-sm leading-6 text-slate-100" style={{ height: expanded ? '70vh' : '20rem' }} />}
      <footer className="border-t border-white/10 px-3 py-2 text-xs text-slate-300">{file.model} · {source.split('\n').length} lines · {onEdit ? 'Code mode uses your edits on the next request.' : 'Earlier version · Download to keep edits.'}</footer>
    </section>
  );
}