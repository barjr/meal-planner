import { CountUp } from '@/components/ui/count-up';
import { Reveal } from '@/components/ui/reveal';
import { stats } from '@/content/site';

/**
 * Measured results from the planner benchmark, in a band under the hero. Each column
 * is its number with its label directly underneath, so the numbers share one top line
 * however many lines a label wraps to.
 */
export function Stats() {
  return (
    <section
      id="results"
      aria-label="Measured results"
      className="scroll-mt-20 border-y border-border bg-surface"
    >
      <Reveal variant="section">
        <ul className="mx-auto grid max-w-6xl grid-cols-1 px-6 py-6 sm:grid-cols-2 sm:py-10 lg:grid-cols-4">
          {stats.map((stat, i) => (
            <Reveal
              as="li"
              key={stat.label}
              delay={i * 110}
              className="flex flex-col gap-1.5 border-border py-5 max-sm:not-first:border-t sm:px-6 sm:py-2 sm:max-lg:nth-[n+3]:mt-8 lg:not-first:border-l lg:first:pl-0 sm:max-lg:odd:pl-0 sm:max-lg:even:border-l"
            >
              <CountUp
                value={stat.value}
                className="font-display text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums"
              />
              <span className="text-sm leading-snug text-muted">{stat.label}</span>
            </Reveal>
          ))}
        </ul>
        <p className="mx-auto max-w-6xl px-6 pb-8 text-xs text-muted">
          Measured on 300 simulated households with prices modelled on Kroger shelf prices.{' '}
          <a
            className="underline underline-offset-2 hover:text-foreground"
            href="https://github.com/barjr/meal-planner/blob/main/docs/planner-results.md"
          >
            See the method
          </a>
        </p>
      </Reveal>
    </section>
  );
}
