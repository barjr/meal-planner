import type { Metadata } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';

import 'lenis/dist/lenis.css';
import './globals.css';

import { SmoothScroll } from '@/components/ui/smooth-scroll';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-jakarta',
});

export const metadata: Metadata = {
  title: 'Budget Meal Planner: a week of meals that fits your grocery budget',
  description:
    'Plans a week of meals within your grocery budget using live Kroger prices, hits everyone’s calorie targets and hands you a priced shopping list.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable}`}>
      <body>
        <SmoothScroll />
        {children}
      </body>
    </html>
  );
}
