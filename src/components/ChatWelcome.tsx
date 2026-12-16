import { ArrowUpRight, Building2, GalleryHorizontalEnd, ImagePlus, Sparkles } from 'lucide-react';
import { FslsBrand } from './FslsBrand';

const starters = [
  { label: 'About FSLS', note: 'Get to know the studio', prompt: 'What can you tell me about Flight Sim Live Intelligence Studio?', icon: Building2 },
  { label: 'Find aircraft photos', note: 'Browse credited reference photos', prompt: 'Show me photos of the Boeing 747-400 and explain what makes it distinctive.', icon: GalleryHorizontalEnd },
  { label: 'Review a livery', note: 'Get feedback on your design', prompt: 'Can you review my livery and suggest ways to improve it?', icon: ImagePlus },
];

export function ChatWelcome({ choose }: { choose: (prompt: string) => void }) {
  return (
    <section className="mx-auto w-full max-w-[860px] px-4 py-5 sm:px-8 sm:py-8" aria-labelledby="welcome-title">
      <div className="fsls-glass relative isolate overflow-hidden rounded-[28px] px-5 py-7 sm:px-8 sm:py-10">
        <div className="fsls-grid pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-1/2 sm:block" />
        <div className="pointer-events-none absolute right-6 top-1/2 hidden size-52 -translate-y-1/2 place-items-center sm:grid lg:right-10" aria-hidden="true">
          <span className="absolute inset-0 rounded-full border border-dashed border-cyan-400/20" />
          <span className="absolute inset-4 rounded-full border border-cyan-400/10" />
          <span className="absolute inset-9 rounded-[28px] border border-white/10 bg-[#0d192b] shadow-[0_0_45px_#38cbe522]" />
          <FslsBrand className="size-32" />
        </div>
        <div className="sm:max-w-[62%]">
          <p className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-400/10 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.18em] text-[var(--runway)]"><span className="flex sm:hidden"><FslsBrand className="size-5" /></span><Sparkles size={13} className="hidden sm:block" /> Flight Sim Live Intelligence Studio</p>
          <h1 id="welcome-title" className="mt-5 text-[34px] font-extrabold leading-[1.05] tracking-[-.055em] sm:text-[49px]">Welcome to <span className="text-[var(--runway)]">FSLS AI.</span></h1>
          <p className="mt-3 max-w-[360px] text-sm leading-relaxed text-[var(--muted-ink)] sm:text-base">Explore aviation, find credited aircraft photos, or share a sim screenshot for feedback.</p>
        </div>
      </div>
      <p className="mb-2.5 mt-5 px-1 text-[10px] font-bold uppercase tracking-[.18em] text-[var(--muted-ink)] sm:mt-6">Try asking</p>
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        {starters.map(({ label, note, prompt, icon: Icon }) => (
          <button key={label} type="button" onClick={() => choose(prompt)} className="fsls-glass group relative flex items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:border-cyan-300/40 hover:bg-[var(--ice)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--runway)] sm:block sm:p-4">
            <span className="inline-grid size-9 shrink-0 place-items-center rounded-[10px] border border-cyan-300/15 bg-cyan-400/10 text-[var(--runway)]"><Icon size={17} /></span>
            <span className="block pr-4 sm:mt-3"><span className="block text-sm font-bold">{label}</span><span className="mt-0.5 block text-xs leading-5 text-[var(--muted-ink)]">{note}</span></span>
            <ArrowUpRight size={15} className="absolute right-3.5 top-3.5 text-[var(--muted-soft)] group-hover:text-[var(--runway)]" />
          </button>
        ))}
      </div>
    </section>
  );
}
