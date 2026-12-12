'use client';

import * as React from 'react';
import Lenis from 'lenis';

/**
 * Smooths mouse-wheel scrolling with Lenis. A notched wheel (common on Windows) moves
 * the page ~100px per click, which makes scroll-linked motion look stepped; Lenis eases
 * each step instead. Touch scrolling stays native, and Lenis is skipped entirely for
 * people who ask for reduced motion.
 */
export function SmoothScroll() {
  React.useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.12,
      // In-page links (#features…) glide too. Sections' scroll-margin keeps them clear
      // of the sticky navbar.
      anchors: true,
    });
    return () => lenis.destroy();
  }, []);

  return null;
}
