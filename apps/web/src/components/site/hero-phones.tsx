'use client';

import * as React from 'react';

import { usePrefersReducedMotion } from '@/lib/use-in-view';

/**
 * Wraps the hero's phones and sets `--scroll` from 0 to 1 as the hero scrolls away,
 * so the phones fan apart and the stat cards drift (see the `phone-*` and `float-*`
 * rules in globals.css). Stays at 0 under reduced motion.
 */
export function HeroPhones({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduce = usePrefersReducedMotion();

  React.useEffect(() => {
    const node = ref.current;
    if (!node || reduce) {
      node?.style.setProperty('--scroll', '0');
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const progress = Math.min(1, Math.max(0, window.scrollY / 700));
      node.style.setProperty('--scroll', progress.toFixed(3));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [reduce]);

  return (
    <div
      ref={ref}
      className="animate-fade-up relative mt-16 h-[460px] w-full max-w-[760px] [animation-delay:380ms] sm:h-[600px]"
    >
      {children}
    </div>
  );
}
