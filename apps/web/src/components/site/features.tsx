import {
  ArrowLeftRight,
  DollarSign,
  ListChecks,
  type LucideIcon,
  Sprout,
  Store,
  Video,
} from 'lucide-react';

import { Reveal } from '@/components/ui/reveal';
import { SectionHeading } from '@/components/ui/section-heading';
import { type Feature, features } from '@/content/site';

const icons: Record<Feature['icon'], LucideIcon> = {
  budget: DollarSign,
  store: Store,
  leaf: Sprout,
  swap: ArrowLeftRight,
  list: ListChecks,
  video: Video,
};

export function Features() {
  return (
    <section
      id="features"
      aria-labelledby="features-title"
      className="mx-auto max-w-6xl scroll-mt-20 px-6 pt-28"
    >
      <Reveal variant="section">
        <Reveal variant="up">
          <SectionHeading
            id="features-title"
            eyebrow="Features"
            title="Built around what you actually pay at the register"
          />
        </Reveal>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, i) => {
            const Icon = icons[feature.icon];
            return (
              <Reveal
                as="li"
                key={feature.title}
                delay={(i % 3) * 120}
                variant="scale"
                className="group rounded-[20px] border border-border bg-surface p-7 hover:border-border-strong hover:shadow-[0_12px_32px_-16px_rgb(15_31_26/0.18)]"
              >
                <span className="flex size-10 items-center justify-center rounded-[10px] bg-primary-soft text-primary transition-transform duration-300 group-hover:scale-110">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-[17px] font-semibold">{feature.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{feature.body}</p>
              </Reveal>
            );
          })}
        </ul>
      </Reveal>
    </section>
  );
}
