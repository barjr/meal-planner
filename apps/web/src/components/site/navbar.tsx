import { ShoppingCart } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { ScrollProgress } from '@/components/ui/scroll-progress';
import { REPO_URL, nav } from '@/content/site';

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/80 backdrop-blur-md">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5"
      >
        <a href="#top" className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-[9px] bg-primary text-white">
            <ShoppingCart className="size-[18px]" aria-hidden="true" />
          </span>
          <span className="whitespace-nowrap font-display text-[17px] font-extrabold tracking-[-0.02em]">
            Budget Meal Planner
          </span>
        </a>
        <div className="flex items-center gap-7 text-sm font-medium">
          <ul className="hidden items-center gap-7 md:flex">
            {nav.map((item) => (
              <li key={item.href}>
                <a href={item.href} className="text-muted transition-colors hover:text-foreground">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          <Button href={REPO_URL} variant="dark" size="sm">
            View the code
          </Button>
        </div>
      </nav>
      <ScrollProgress />
    </header>
  );
}
