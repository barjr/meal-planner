'use client';

import * as React from 'react';

/** How far each moving piece travels by the time the hero has scrolled away (p = 1). */
const MOTION: Record<string, (p: number) => string> = {
  'phone-back': (p) => `translate3d(${-70 * p}px, 0, 0) rotate(${-5 * p}deg)`,
  'phone-front': (p) => `translate3d(${50 * p}px, ${-40 * p}px, 0) rotate(${4 * p}deg)`,
  'drift-up': (p) => `translate3d(0, ${-90 * p}px, 0)`,
  'drift-down': (p) => `translate3d(0, ${60 * p}px, 0)`,
};

/** Scroll distance over which the effect plays out. */
const RANGE = 700;

/**
 * As the hero scrolls away, its phones fan apart and the stat cards drift. Each piece
 * marked `data-scroll-motion` gets its transform written directly, once per frame at
 * most and only while the hero is on screen: no React state, no CSS variables that
 * would restyle the whole subtree, and only compositor-friendly transforms.
 */
export function HeroPhones({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const pieces = Array.from(node.querySelectorAll<HTMLElement>('[data-scroll-motion]'));
    let frame = 0;
    let last = -1;
    const update = () => {
      frame = 0;
      const p = Math.min(1, Math.max(0, window.scrollY / RANGE));
      if (p === last) return;
      last = p;
      for (const piece of pieces) {
        piece.style.transform = MOTION[piece.dataset.scrollMotion ?? '']?.(p) ?? '';
      }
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
  }, []);

  return (
    <div
      ref={ref}
      className="animate-fade-up relative mt-16 h-[460px] w-full max-w-[760px] [animation-delay:380ms] sm:h-[600px]"
    >
      {children}
    </div>
  );
}
