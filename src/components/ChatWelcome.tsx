import { ArrowUpRight, Building2, GalleryHorizontalEnd, ImagePlus, Code2, Globe, Palette } from 'lucide-react';
import { FslsBrand } from './FslsBrand';

const starters = [
  { label: 'Build software', note: 'Design, preview and export a project', prompt: 'Build a responsive airport departure board with filters, sample data and a clock.', icon: Code2, mode: 'code' },
  { label: 'Search the web', note: 'Find current answers with sources', prompt: 'Find recent flight simulator releases and link the official announcements.', icon: Globe, mode: 'web' },
  { label: 'Generate an image', note: 'Turn a description into artwork', prompt: 'A cinematic illustration of a vintage seaplane on a misty alpine lake at dawn', icon: Palette, mode: 'image' },
  { label: 'About FSLS', note: 'Get to know the studio', prompt: 'What can you tell me about Flight Simulation Live Intelligence Studio?', mode: 'chat', icon: Building2 },
  { label: 'Find aircraft photos', note: 'Browse credited reference photos', prompt: 'Show me photos of the Boeing 747-400 and explain what makes it distinctive.', mode: 'chat', icon: GalleryHorizontalEnd },
  { label: 'Review a livery', note: 'Get feedback on your design', prompt: 'Can you review my livery and suggest ways to improve it?', mode: 'chat', icon: ImagePlus },
] as const;

export function ChatWelcome({ choose }: { choose: (prompt: string, tool: typeof starters[number]["mode"]) => void }) {
  return (
    <section className="launch mx-auto w-full max-w-[910px] px-5 py-6 sm:px-10" aria-labelledby="welcome-title">
      <div className="flight-banner">
        <div className="flight-mark" aria-hidden="true"><FslsBrand className="size-40" /></div>
        <h1 id="welcome-title">Where are we<br/><span>headed today?</span></h1>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {starters.map(({ label, note, prompt, mode, icon: Icon }) => (
          <button key={label} type="button" onClick={() => choose(prompt, mode)} className="launch-action group">
            <span className="launch-icon"><Icon size={19} /></span>
            <span><strong className="block text-sm">{label}</strong><span className="mt-1 block text-xs leading-5 text-[var(--muted-ink)]">{note}</span></span>
            <ArrowUpRight size={15} className="absolute right-3 top-3 text-slate-500 group-hover:text-cyan-200" />
          </button>
        ))}
      </div>
    </section>
  );
}
