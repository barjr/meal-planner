import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

/** shadcn/ui-style button. Rendered as a link when given `href`, since every CTA here navigates. */
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-[15px] font-semibold transition-all duration-150 hover:-translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary:
          'bg-primary text-white shadow-[0_8px_24px_-8px_rgb(4_120_87/0.6)] hover:bg-primary-hover',
        dark: 'bg-foreground text-white hover:bg-black',
        outline: 'border border-border-strong bg-surface text-foreground hover:bg-background',
        bright: 'bg-ink-bar text-ink hover:bg-ink-accent',
        ghost: 'border border-ink-line text-white hover:bg-ink-raised',
      },
      size: {
        sm: 'h-10 px-4 text-sm',
        md: 'h-12 px-5',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

type ButtonProps = React.ComponentProps<'a'> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <a className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
