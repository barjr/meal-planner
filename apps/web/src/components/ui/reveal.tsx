'use client';

import * as React from 'react';

import { cn } from '@/lib/utils';

type RevealProps = {
  children: React.ReactNode;
  className?: string;
  /** Delay in ms, for staggering items in a row or grid. */
  delay?: number;
  /** Rendered element. Defaults to a div. */
  as?: 'div' | 'li' | 'section';
};

/**
 * Fades and lifts its children into place the first time they scroll into view.
 *
 * Content is visible by default and only hidden once JavaScript has run, so the page
 * still reads with scripts off, and the animation is skipped for people who ask for
 * reduced motion.
 */
export function Reveal({ children, className, delay = 0, as: Tag = 'div' }: RevealProps) {
  const ref = React.useRef<HTMLElement>(null);
  const [state, setState] = React.useState<'static' | 'hidden' | 'shown'>('static');

  React.useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    setState('hidden');
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState('shown');
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.15 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref as React.Ref<never>}
      data-reveal={state}
      style={state === 'static' ? undefined : { transitionDelay: `${delay}ms` }}
      className={cn(
        'transition-[opacity,transform,filter] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]',
        state === 'hidden' && 'translate-y-6 opacity-0 blur-[2px]',
        className,
      )}
    >
      {children}
    </Tag>
  );
}
