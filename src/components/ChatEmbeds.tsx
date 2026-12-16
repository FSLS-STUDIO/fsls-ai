import { useState } from 'react';
import { ArrowUpRight, BookOpen, GalleryHorizontalEnd, ImageOff, Scale, Sparkles } from 'lucide-react';
import type { PhotoEmbed, RichCard } from '@/lib/chat';

const styles = {
  highlights: { label: 'Highlights', Icon: Sparkles },
  comparison: { label: 'Comparison', Icon: Scale },
  references: { label: 'References', Icon: BookOpen },
};

export function ChatEmbeds({ cards, photos }: { cards?: RichCard[]; photos?: PhotoEmbed[] }) {
  return <div className="space-y-3">
    {cards?.map(({ kind, title, rows }, index) => {
      const { Icon, label } = styles[kind];
      return <section key={index} aria-label={label} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--field)] px-4 py-3.5 sm:px-5">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.15em] text-[var(--runway)]"><Icon size={14} /> {label}</p>
        <h3 className="mt-1.5 text-base font-bold">{title}</h3>
        <dl className="mt-2 divide-y divide-[var(--line)]">
          {rows.map(({ label: term, value }, row) => <div key={row} className="grid min-w-0 gap-0.5 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-3">
            <dt className="break-words font-semibold">{term}</dt><dd className="break-words text-[var(--muted-ink)]">{value}</dd>
          </div>)}
        </dl>
      </section>;
    })}
    {!!photos?.length && <section aria-label="Aircraft photos" className="rounded-2xl border border-[var(--line)] bg-[var(--field)] p-3 sm:p-4">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-1.5"><h3 className="flex items-center gap-2 text-sm font-bold"><GalleryHorizontalEnd size={17} className="text-[var(--runway)]" /> Aircraft photos</h3><span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-ink)]">Wikimedia Commons</span></header>
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">{photos.map((photo) => <PhotoCard key={photo.source} photo={photo} />)}</div>
    </section>}
  </div>;
}

function PhotoCard({ photo }: { photo: PhotoEmbed }) {
  const [unavailable, setUnavailable] = useState(false);
  return <figure className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--paper)]">
    <a href={photo.source} target="_blank" rel="noopener noreferrer" aria-label={`View original on Wikimedia Commons: ${photo.caption}`} className="group relative grid aspect-video place-items-center bg-[#050a12] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-300">
      {unavailable ? <span className="flex items-center gap-2 px-2 text-xs text-[var(--muted-ink)]"><ImageOff size={16} /> Preview unavailable</span> : <img alt={photo.caption} src={photo.thumbnail} referrerPolicy="no-referrer" className="absolute inset-0 h-full w-full object-contain" onError={() => setUnavailable(true)} />}
      <span className="absolute right-2 top-2 rounded-md border border-white/20 bg-[#071421]/95 p-1.5 text-white group-hover:text-[var(--runway)]"><ArrowUpRight aria-hidden size={14} /></span>
    </a>
    <figcaption className="flex flex-1 flex-col gap-1 break-words p-3">
      <p className="text-xs font-semibold leading-snug">{photo.caption}</p>
      <p className="text-xs leading-snug text-[var(--muted-ink)]">Credit: {photo.credit}</p>
      <p className="mt-auto pt-1 text-[11px] text-[var(--muted-ink)]">{photo.licenseUrl ? <a href={photo.licenseUrl} target="_blank" rel="noopener noreferrer" className="text-[var(--runway)] underline underline-offset-2">{photo.license}</a> : photo.license} <span aria-hidden="true">·</span> <a href={photo.source} target="_blank" rel="noopener noreferrer" className="text-[var(--runway)] underline underline-offset-2">Source</a></p>
    </figcaption>
  </figure>;
}
