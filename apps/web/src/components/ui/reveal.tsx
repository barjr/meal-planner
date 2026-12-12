'use client';

import * as React from 'react';

import { cn } from '@/lib/utils';
import { useInView } from '@/lib/use-in-view';

export type RevealVariant = 'section' | 'up' | 'left' | 'right' | 'scale';

type RevealProps = {
  children: React.ReactNode;
  className?: string;
  /** Delay in ms, for staggering items in a row or grid. */
  delay?: number;
  /** Direction the content arrives from. */
  variant?: RevealVariant;
  /** Rendered element. Defaults to a div. */
  as?: 'div' | 'li' | 'section';
};

/**
 * Use `variant="section"` around a whole section so it glides in as one piece, and the
 * smaller variants inside it to cascade its items.
 *
 * Slides, scales and fades its children into place the first time they scroll into
 * view. The motion itself lives in globals.css (`[data-reveal]`): with "reduce motion"
 * turned on in the OS, content still fades in but does not move.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  variant = 'up',
  as: Tag = 'div',
}: RevealProps) {
  const [ref, state] = useInView<HTMLElement>();

  return (
    <Tag
      ref={ref as React.Ref<never>}
      data-reveal={state}
      data-variant={variant}
      style={state === 'static' ? undefined : { transitionDelay: `${delay}ms` }}
      className={cn(className)}
    >
      {children}
    </Tag>
  );
}
