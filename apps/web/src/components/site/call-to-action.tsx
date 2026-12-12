import { Button } from '@/components/ui/button';
import { Reveal } from '@/components/ui/reveal';
import { REPO_URL } from '@/content/site';

export function CallToAction() {
  return (
    <section aria-labelledby="cta-title" className="mx-auto max-w-6xl px-6 py-28">
      <Reveal
        variant="section"
        className="relative overflow-hidden rounded-[28px] bg-ink px-6 py-16 text-center text-white sm:px-10"
      >
        <div
          className="absolute left-1/2 top-[-120px] h-[280px] w-[560px] max-w-full -translate-x-1/2 bg-[radial-gradient(closest-side,rgb(52_211_153/0.35),transparent)]"
          aria-hidden="true"
        />
        <h2
          id="cta-title"
          className="relative font-display text-3xl font-extrabold tracking-[-0.03em] sm:text-[40px]"
        >
          Spend less. Eat well. Plan in seconds.
        </h2>
        <p className="relative mx-auto mt-4 max-w-lg text-[17px] leading-relaxed text-ink-muted">
          Run it on your own phone with Expo, or read how the planner turns a budget into a week of
          meals.
        </p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Button href={`${REPO_URL}#running-the-app-on-your-phone`} variant="bright">
            Run it on your phone
          </Button>
          <Button href={`${REPO_URL}/blob/main/docs/planner.md`} variant="ghost">
            How the planner works
          </Button>
        </div>
      </Reveal>
    </section>
  );
}
