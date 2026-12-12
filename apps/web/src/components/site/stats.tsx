import { Reveal } from '@/components/ui/reveal';
import { stats } from '@/content/site';

/** Measured results from the planner benchmark, in a band under the hero. */
export function Stats() {
  return (
    <section
      id="results"
      aria-label="Measured results"
      className="scroll-mt-20 border-y border-border bg-surface"
    >
      <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-6 py-10 lg:grid-cols-4">
        {stats.map((stat, i) => (
          <Reveal key={stat.label} delay={i * 80} className="flex flex-col-reverse">
            <dt className="mt-1 text-sm text-muted">{stat.label}</dt>
            <dd className="font-display text-[34px] font-extrabold tracking-[-0.03em] sm:text-[40px]">
              {stat.value}
            </dd>
          </Reveal>
        ))}
      </dl>
      <p className="mx-auto max-w-6xl px-6 pb-8 text-xs text-muted">
        Measured on 300 simulated households with prices modelled on Kroger shelf prices.{' '}
        <a
          className="underline underline-offset-2 hover:text-foreground"
          href="https://github.com/barjr/meal-planner/blob/main/docs/planner-results.md"
        >
          See the method
        </a>
      </p>
    </section>
  );
}
