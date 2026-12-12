import { Reveal } from '@/components/ui/reveal';
import { SectionHeading } from '@/components/ui/section-heading';
import { steps } from '@/content/site';

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="mx-auto max-w-6xl scroll-mt-20 px-6 pt-28"
    >
      <Reveal variant="section">
        <Reveal variant="up">
          <SectionHeading
            id="how-title"
            eyebrow="How it works"
            title="Three steps to a planned week"
          />
        </Reveal>
        <ol className="mt-12 grid gap-8 md:grid-cols-3">
          {steps.map((step, i) => (
            <Reveal
              as="li"
              key={step.title}
              delay={i * 160}
              variant="right"
              className="border-t-2 border-foreground pt-5"
            >
              <span className="font-display font-extrabold text-primary" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <h3 className="mt-2 text-[19px] font-semibold">{step.title}</h3>
              <p className="mt-2 leading-relaxed text-muted">{step.body}</p>
            </Reveal>
          ))}
        </ol>
      </Reveal>
    </section>
  );
}
