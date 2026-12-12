import { cn } from '@/lib/utils';

type Props = { eyebrow: string; title: string; id?: string; className?: string };

/** The small uppercase label and large title that open each section. */
export function SectionHeading({ eyebrow, title, id, className }: Props) {
  return (
    <div className={cn('max-w-2xl', className)}>
      <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-primary">
        {eyebrow}
      </p>
      <h2
        id={id}
        className="mt-3 font-display text-4xl font-extrabold leading-[1.1] tracking-[-0.03em] sm:text-[44px]"
      >
        {title}
      </h2>
    </div>
  );
}
