'use client';

import * as React from 'react';

export type InViewState = 'static' | 'hidden' | 'shown';

/**
 * Tracks whether an element has scrolled into view, once.
 *
 * Starts as 'static' (fully visible, as the server rendered it) so nothing is lost
 * before JavaScript runs or where IntersectionObserver is missing. After mount it
 * becomes 'hidden' until the element is in view, then 'shown' for good.
 */
export function useInView<T extends Element>(threshold = 0.2) {
  const ref = React.useRef<T>(null);
  const [state, setState] = React.useState<InViewState>('static');

  React.useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    setState('hidden');
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          // Wait a frame so the hidden state paints first and the transition runs
          // even for elements that are already on screen.
          requestAnimationFrame(() => setState('shown'));
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -12% 0px', threshold },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold]);

  return [ref, state] as const;
}

/** True when the visitor has asked the OS for reduced motion. */
export function usePrefersReducedMotion() {
  const [reduce, setReduce] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return;
    setReduce(query.matches);
    const onChange = (e: MediaQueryListEvent) => setReduce(e.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return reduce;
}
