'use client';

import * as React from 'react';

import { useInView, usePrefersReducedMotion } from '@/lib/use-in-view';

type Props = { value: string; duration?: number; className?: string };

/** Splits "90.7%" or "145 ms" into its number and the text around it. */
export function parseFigure(value: string) {
  const match = value.match(/^(\D*)([\d,]*\.?\d+)(.*)$/);
  if (!match) return null;
  const [, prefix, digits, suffix] = match;
  const decimals = digits.includes('.') ? digits.split('.')[1].length : 0;
  return { prefix, target: Number(digits.replace(/,/g, '')), decimals, suffix };
}

/**
 * Counts a figure up from zero when it scrolls into view. The final value is what
 * the server renders and what screen readers get, so the count is decoration only.
 */
export function CountUp({ value, duration = 1400, className }: Props) {
  const [ref, state] = useInView<HTMLSpanElement>(0.5);
  const reduce = usePrefersReducedMotion();
  const figure = React.useMemo(() => parseFigure(value), [value]);
  const [shown, setShown] = React.useState(value);

  React.useEffect(() => {
    if (!figure || reduce) return setShown(value);
    if (state === 'hidden') return setShown(format(figure, 0));
    if (state !== 'shown') return;

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      setShown(format(figure, figure.target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state, figure, reduce, value, duration]);

  return (
    <span ref={ref} className={className}>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}

function format(f: NonNullable<ReturnType<typeof parseFigure>>, n: number) {
  return `${f.prefix}${n.toFixed(f.decimals)}${f.suffix}`;
}
