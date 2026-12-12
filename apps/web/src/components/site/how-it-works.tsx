import { SectionHeading } from '@/components/ui/section-heading';
import { steps } from '@/content/site';

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      aria-labelledby="how-title"
      className="mx-auto max-w-6xl scroll-mt-20 px-6 pt-28"
    >
      <div>
        <SectionHeading
          id="how-title"
          eyebrow="How it works"
          title="Three steps to a planned week"
        />
      </div>
      <ol className="mt-12 grid gap-8 md:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.title} className="border-t-2 border-foreground pt-5">
            <span className="font-display font-extrabold text-primary" aria-hidden="true">
              {String(i + 1).padStart(2, '0')}
            </span>
            <h3 className="mt-2 text-[19px] font-semibold">{step.title}</h3>
            <p className="mt-2 leading-relaxed text-muted">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
