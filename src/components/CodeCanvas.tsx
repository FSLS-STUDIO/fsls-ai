import { useState } from 'react';
import type { Message } from '@/lib/chat';
import { archive, download, preview, type SourceFile } from './project';
import { Code2, Play, Maximize2, Minimize2, FilePlus2, FolderDown } from 'lucide-react';

type Props = { file: NonNullable<Message['canvas']>; onEdit?: (source: string) => void; busy?: boolean };

export function CodeCanvas({ file, onEdit, busy }: Props) {
  const original = file.files ?? [{ filename: file.filename, source: file.source }];
  const [files, setFiles] = useState(original);
  const [selected, select] = useState(0);
  const [expanded, expand] = useState(false);
  const [page, show] = useState('');
  const [notice, report] = useState('');
  const current = files[selected];
  const entry = /\.html?$/i.test(current.filename) ? current : files.find(f => /\.html?$/i.test(f.filename));
  const changed = files.filter((f,i) => original[i]?.source !== f.source);

  function update(next: SourceFile[]) {
    if (next.reduce((n,f) => n + f.source.length, 0) > 180000) return report('Project limit reached (180,000 characters).');
    setFiles(next);
    onEdit?.('FSLS_PROJECT:' + JSON.stringify(next));
    report('');
    show('');
  }

  function add() {
    const filename = window.prompt('New file path, for example src/helpers.js')?.trim();
    if (!filename) return;
    if (!/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(filename) || filename.length > 120 ||
      files.some(f => f.filename.toLowerCase() === filename.toLowerCase())) return report('Use a unique relative path without spaces.');
    update([...files, { filename, source: '' }]);
    select(files.length);
  }

  function run() {
    if (!entry) return;
    try { show(preview(files, entry)); }
    catch { report('Check the asset paths in your HTML.'); }
  }

  return (
    <section aria-label="Code canvas" className={`overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#091321] text-xs text-slate-200 shadow-xl ${expanded ? 'fixed inset-2 z-50 flex flex-col' : 'mt-4'}`}>
      <header className="flex flex-wrap items-center gap-1 border-b border-white/10 p-2 [&_button]:flex [&_button]:items-center [&_button]:gap-1.5 [&_button]:rounded-lg [&_button]:p-2 [&_button:hover]:bg-white/10">
        <strong className="mr-auto px-2 font-mono text-cyan-200">Project files</strong>
        <button onClick={() => show('')}><Code2 size={15}/>Code</button>
        {entry && <button onClick={run}><Play size={14}/>Preview</button>}
        <button className="bg-cyan-400/15 text-cyan-200" onClick={() => download('fsls-project.zip', archive(files))}><FolderDown size={15}/>Export ZIP</button>
        <button aria-label={expanded ? 'Collapse editor' : 'Expand editor'} onClick={() => expand(!expanded)}>{expanded ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}</button>
      </header>
      <nav aria-label="Project files" className="flex shrink-0 overflow-x-auto border-b border-white/10 bg-[#101e32]">
        {files.map((f,i) => <button key={f.filename} onClick={() => { select(i); show(''); report(''); }} className={`whitespace-nowrap border-b-2 px-3 py-3 font-mono ${selected === i ? 'border-cyan-300 text-cyan-200' : 'border-transparent text-slate-400'}`}>{f.filename}{changed.includes(f) && ' •'}</button>)}
        <button aria-label="Add file" className="p-3" disabled={busy || files.length >= 24} onClick={add}><FilePlus2 size={15}/></button>
      </nav>
      {page ? <iframe sandbox="allow-scripts" title="Sandboxed web preview" srcDoc={page} referrerPolicy="no-referrer" className="block h-[45vh] min-h-0 w-full flex-1 bg-white"/> :
        <textarea aria-label="Source code" spellCheck={false} readOnly={busy} wrap="off" maxLength={80000} className="block h-[40vh] min-h-0 w-full flex-1 resize-y bg-transparent p-4 font-mono text-sm leading-6 text-slate-100" value={current.source} onChange={event => update(files.map((f,i) => i === selected ? {...f, source:event.target.value} : f))}/>}
      <footer className="flex flex-wrap items-center gap-3 border-t border-white/10 p-3 text-cyan-200">
        <span role="status" className="mr-auto text-slate-400">{notice || (changed.length ? changed.length + ' edited · ' + (onEdit ? 'Send in Code to revise' : 'Export to keep edits') : files.length + ' files · ' + current.source.split('\n').length + ' lines')}</span>
        <button onClick={async () => { try { await navigator.clipboard.writeText(current.source); report('Copied'); } catch { report('Select the source to copy manually.'); } }}>Copy</button>
        <button onClick={() => download(current.filename.split('/').pop()!, new Blob([current.source]))}>Download file</button>
        {changed.includes(current) && original[selected] && <button disabled={busy} onClick={() => update(files.map((f,i) => i === selected ? original[i] : f))}>Reset file</button>}
      </footer>
    </section>
  );
}
