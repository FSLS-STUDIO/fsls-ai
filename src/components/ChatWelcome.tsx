import { ArrowUpRight, Building2, MessagesSquare, Plane, Sparkles } from 'lucide-react';

const starters = [
  { label: 'About FSLS', note: 'Get to know our company', prompt: 'What can you tell me about FSLS?', icon: Building2 },
  { label: 'Aircraft questions', note: 'Explore the world of flight', prompt: 'How do propeller aircraft differ from jets?', icon: Plane },
  { label: 'Just chat', note: 'Start a conversation', prompt: 'Hi! Tell me a fun aviation fact to get us started.', icon: MessagesSquare },
];

export function ChatWelcome({ choose }: { choose: (prompt: string) => void }) {
  return (
    <section className="mx-auto flex w-full max-w-[790px] flex-col items-center px-4 py-5 text-center sm:px-8 sm:py-8" aria-labelledby="welcome-title">
      <div className="inline-flex items-center gap-2 rounded-full border border-[#d8e5fb] bg-[var(--ice)] px-3.5 py-1.5 text-[10px] font-extrabold uppercase tracking-[.15em] text-[var(--runway)]"><Sparkles size={13} /> Your aviation assistant</div>
      <img src="/assets/hangar.png" alt="A small propeller airplane parked outside an open hangar" width="360" height="240" className="my-1 h-[130px] w-[260px] object-contain mix-blend-multiply sm:my-2 sm:h-[200px] sm:w-[350px]" />
      <h1 id="welcome-title" className="text-[32px] font-extrabold leading-[1.09] tracking-[-.055em] text-[var(--ink)] sm:text-[52px]">Welcome to <span className="text-[var(--runway)]">FSLS AI.</span></h1>
      <p className="mt-3 max-w-[440px] text-sm leading-relaxed text-[var(--muted-ink)] sm:text-base">Ask about FSLS, explore the world of aircraft, or just say hello. Where shall we start?</p>
      <div className="mt-6 grid w-full gap-2 sm:mt-8 sm:grid-cols-3 sm:gap-3.5">
        {starters.map(({ label, note, prompt, icon: Icon }) => (
          <button key={label} type="button" onClick={() => choose(prompt)} className="group relative flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-white p-3 text-left shadow-[0_2px_7px_#16305a08] transition-colors hover:border-[#b4c9ef] hover:bg-[#f7faff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--runway)] sm:block sm:p-4">
            <span className="inline-grid size-9 shrink-0 place-items-center rounded-[10px] bg-[var(--ice)] text-[var(--runway)]"><Icon size={17} /></span>
            <span className="block pr-5 sm:mt-3"><span className="block text-sm font-bold">{label}</span><span className="mt-0.5 block text-xs leading-5 text-[var(--muted-ink)]">{note}</span></span>
            <ArrowUpRight size={15} className="absolute right-3.5 top-3.5 text-[var(--muted-ink)] group-hover:text-[var(--runway)]" />
          </button>
        ))}
      </div>
    </section>
  );
}
