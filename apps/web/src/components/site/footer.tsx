import { Reveal } from '@/components/ui/reveal';

export function Footer() {
  return (
    <footer className="border-t border-border">
      <Reveal
        variant="section"
        className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-6 py-7 text-[13px] text-muted"
      >
        <span>Budget Meal Planner · A portfolio project</span>
        <span>Prices from the Kroger public API. Not affiliated with Kroger.</span>
      </Reveal>
    </footer>
  );
}
