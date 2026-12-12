import { render, screen, within } from '@testing-library/react';

import Home from '@/app/page';
import { features, stats, steps } from '@/content/site';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('landing page', () => {
  beforeEach(() => render(<Home />));

  it('has one h1 with the headline', () => {
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1).toHaveLength(1);
    expect(h1[0]).toHaveTextContent('A week of meals that fits your grocery budget');
  });

  it('links the hero calls to action', () => {
    const hero = screen.getByRole('region', { name: /grocery budget/i });
    expect(within(hero).getByRole('link', { name: /view the code/i })).toHaveAttribute(
      'href',
      'https://github.com/barjr/meal-planner',
    );
    expect(within(hero).getByRole('link', { name: /see how it works/i })).toHaveAttribute(
      'href',
      '#how-it-works',
    );
  });

  it('shows the app screens with alt text', () => {
    expect(screen.getByAltText(/week plan/i)).toBeInTheDocument();
    expect(screen.getByAltText(/shopping list/i)).toBeInTheDocument();
  });

  it('pairs every stat with its own label', () => {
    const results = screen.getByRole('region', { name: 'Measured results' });
    const items = within(results).getAllByRole('listitem');
    expect(items).toHaveLength(stats.length);
    // Each number sits in the same item as its own label, number first.
    stats.forEach((stat, i) => {
      expect(items[i].textContent).toMatch(
        new RegExp(`^${escape(stat.value)}.*${escape(stat.label)}$`),
      );
    });
  });

  it('lists every feature and step', () => {
    const featureList = screen.getByRole('region', { name: /register/i });
    expect(within(featureList).getAllByRole('listitem')).toHaveLength(features.length);
    const how = screen.getByRole('region', { name: /three steps/i });
    expect(within(how).getAllByRole('listitem')).toHaveLength(steps.length);
  });

  it('gives every in-page link a target that exists', () => {
    const anchors = screen
      .getAllByRole('link')
      .map((a) => a.getAttribute('href') ?? '')
      .filter((href) => href.startsWith('#'));
    expect(anchors.length).toBeGreaterThan(0);
    for (const href of anchors) {
      expect(document.getElementById(href.slice(1))).not.toBeNull();
    }
  });

  it('reveals every section below the hero as a whole when scrolled to', () => {
    const sections = [
      screen.getByRole('region', { name: 'Measured results' }),
      screen.getByRole('region', { name: /register/i }),
      screen.getByRole('region', { name: /three steps/i }),
      screen.getByRole('region', { name: /plan in seconds/i }),
      screen.getByRole('contentinfo'),
    ];
    for (const section of sections) {
      expect(section.querySelector('[data-variant="section"]')).not.toBeNull();
    }
  });
});
