import Image from 'next/image';
import { ArrowRight, Play } from 'lucide-react';

import { HeroPhones } from '@/components/site/hero-phones';
import { Button } from '@/components/ui/button';
import { REPO_URL } from '@/content/site';

/** Hero: badge, headline, two calls to action and the app's real screens in phone frames. */
export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="relative overflow-hidden">
      <div className="bg-grid absolute inset-0" aria-hidden="true" />
      <div
        className="absolute left-1/2 top-[360px] h-[420px] w-[720px] max-w-full -translate-x-1/2 bg-[radial-gradient(closest-side,rgb(52_211_153/0.28),transparent)]"
        aria-hidden="true"
      />

      <div className="relative mx-auto flex max-w-6xl flex-col items-center px-6 pb-12 pt-20 text-center sm:pt-24">
        <a
          href="#results"
          className="animate-fade-up inline-flex items-center gap-2.5 rounded-full border border-border-strong bg-surface py-1 pl-1 pr-3.5 text-[13px] font-medium shadow-sm transition-colors hover:border-primary"
        >
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-primary-hover">
            New
          </span>
          Live prices from your <span className="max-sm:hidden">nearby</span> Kroger store
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </a>

        <h1
          id="hero-title"
          className="animate-fade-up mt-7 max-w-4xl font-display text-[40px] font-extrabold leading-[1.04] tracking-[-0.025em] [animation-delay:80ms] sm:text-6xl lg:text-[72px]"
        >
          A week of meals that fits your <span className="text-primary">grocery budget</span>
        </h1>

        <p className="animate-fade-up mt-6 max-w-[620px] text-lg leading-relaxed text-muted [animation-delay:160ms] sm:text-[19px]">
          Tell it what you can spend and who you are feeding. It plans 21 meals that stay under
          budget, hit everyone&apos;s calories and share ingredients, then hands you a priced
          shopping list.
        </p>

        <div className="animate-fade-up mt-9 flex flex-wrap justify-center gap-3 [animation-delay:240ms]">
          <Button href={REPO_URL}>
            View the code
            <ArrowRight aria-hidden="true" />
          </Button>
          <Button href="#how-it-works" variant="outline">
            <Play className="fill-current" aria-hidden="true" />
            See how it works
          </Button>
        </div>
        <p className="animate-fade-up mt-5 text-[13px] text-muted [animation-delay:300ms]">
          Free for iPhone and Android · No account needed
        </p>

        <HeroPhones>
          <PhoneFrame
            src="/screens/shopping.png"
            alt="Shopping list grouped by store section with Kroger prices"
            className="-translate-x-[92%] -rotate-[4deg] max-sm:hidden"
            motion="phone-back"
          />
          <PhoneFrame
            src="/screens/week.png"
            alt="The week plan with budget left and calories planned"
            className="top-6 -translate-x-1/2 rotate-[3deg] sm:-translate-x-[8%]"
            motion="phone-front"
            priority
          />
          <FloatingStat
            position="left-0 top-[150px]"
            motion="drift-up"
            className="border border-border bg-surface"
            label="Budget left this week"
            value="$37.85"
            valueClass="text-primary"
            labelClass="text-muted"
          />
          <FloatingStat
            position="right-0 top-[330px]"
            motion="drift-down"
            className="bg-ink text-white [animation-delay:-3s]"
            label="Calories planned"
            value="100% of target"
            valueClass="text-ink-accent"
            labelClass="text-ink-muted"
          />
        </HeroPhones>
      </div>
      <div
        className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-b from-transparent to-background"
        aria-hidden="true"
      />
    </section>
  );
}

function PhoneFrame({
  src,
  alt,
  className,
  motion,
  priority,
}: {
  src: string;
  alt: string;
  className?: string;
  motion: 'phone-back' | 'phone-front';
  priority?: boolean;
}) {
  return (
    <div
      data-scroll-motion={motion}
      className={`absolute left-1/2 w-[230px] rounded-[40px] bg-ink p-2.5 shadow-[0_40px_80px_-24px_rgb(15_31_26/0.45)] will-change-transform sm:w-[270px] sm:rounded-[44px] ${className ?? ''}`}
    >
      <Image
        src={src}
        alt={alt}
        width={390}
        height={844}
        priority={priority}
        className="block h-auto w-full rounded-[30px] sm:rounded-[34px]"
      />
    </div>
  );
}

function FloatingStat({
  position,
  motion,
  className,
  label,
  value,
  valueClass,
  labelClass,
}: {
  position: string;
  motion: 'drift-up' | 'drift-down';
  className: string;
  label: string;
  value: string;
  valueClass: string;
  labelClass: string;
}) {
  return (
    <div
      data-scroll-motion={motion}
      className={`absolute hidden will-change-transform md:block ${position}`}
    >
      <div
        className={`animate-float rounded-2xl px-4 py-3.5 text-left shadow-[0_16px_40px_-16px_rgb(0_0_0/0.25)] ${className}`}
      >
        <div className={`text-xs font-medium ${labelClass}`}>{label}</div>
        <div className={`font-display text-2xl font-extrabold tabular-nums ${valueClass}`}>
          {value}
        </div>
      </div>
    </div>
  );
}
