import { ArrowUpRight, Building2, GalleryHorizontalEnd, ImagePlus, Code2, Globe, Palette } from 'lucide-react';
import { FslsBrand } from './FslsBrand';

const starters = [
  { label: 'Build software', note: 'Design, preview and export a project', prompt: 'Build a responsive airport departure board with filters, sample data and a clock.', icon: Code2, mode: 'code' },
  { label: 'Search the web', note: 'Find current answers with sources', prompt: 'Find recent flight simulator releases and link the official announcements.', icon: Globe, mode: 'web' },
  { label: 'Generate an image', note: 'Turn a description into artwork', prompt: 'A cinematic illustration of a vintage seaplane on a misty alpine lake at dawn', icon: Palette, mode: 'image' },
  { label: 'About FSLS', note: 'Get to know the studio', prompt: 'What can you tell me about Flight Sim Live Intelligence Studio?', mode: 'chat', icon: Building2 },
  { label: 'Find aircraft photos', note: 'Browse credited reference photos', prompt: 'Show me photos of the Boeing 747-400 and explain what makes it distinctive.', mode: 'chat', icon: GalleryHorizontalEnd },
  { label: 'Review a livery', note: 'Get feedback on your design', prompt: 'Can you review my livery and suggest ways to improve it?', mode: 'chat', icon: ImagePlus },
] as const;

export function ChatWelcome({ choose }: { choose: (prompt: string, tool: typeof starters[number]["mode"]) => void }) {
  return (
    <section className="mx-auto w-full max-w-[860px] px-4 py-5 sm:px-8 sm:py-8" aria-labelledby="welcome-title">
      <div className="mb-7 text-center">
        <FslsBrand className="mx-auto mb-2 size-20 drop-shadow-[0_0_24px_#22d3ee55]" />
        <h1 id="welcome-title" className="text-3xl font-bold tracking-tight sm:text-5xl">What would you like to <span className="text-cyan-300">create?</span></h1>
      </div>
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        {starters.map(({ label, note, prompt, mode, icon: Icon }) => (
          <button key={label} type="button" onClick={() => choose(prompt, mode)} className="fsls-glass group relative flex items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:border-cyan-300/40 hover:bg-[var(--ice)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--runway)] sm:block sm:p-4">
            <span className="inline-grid size-9 shrink-0 place-items-center rounded-[10px] border border-cyan-300/15 bg-cyan-400/10 text-[var(--runway)]"><Icon size={17} /></span>
            <span className="block pr-4 sm:mt-3"><span className="block text-sm font-bold">{label}</span><span className="mt-0.5 block text-xs leading-5 text-[var(--muted-ink)]">{note}</span></span>
            <ArrowUpRight size={15} className="absolute right-3.5 top-3.5 text-[var(--muted-soft)] group-hover:text-[var(--runway)]" />
          </button>
        ))}
      </div>
    </section>
  );
}

