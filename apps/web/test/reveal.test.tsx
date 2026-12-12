import { act, render, screen } from '@testing-library/react';

import { Reveal } from '@/components/ui/reveal';

import { installFakes } from './helpers/observer';

let fakes: ReturnType<typeof installFakes>;

beforeEach(() => {
  fakes = installFakes();
});

afterEach(() => jest.restoreAllMocks());

describe('Reveal', () => {
  it('hides content until it scrolls into view, then shows it once', () => {
    render(
      <Reveal delay={120} variant="left">
        Hello
      </Reveal>,
    );
    const el = screen.getByText('Hello');
    expect(el).toHaveAttribute('data-reveal', 'hidden');
    expect(el).toHaveAttribute('data-variant', 'left');
    expect(el).toHaveStyle({ transitionDelay: '120ms' });

    act(() => fakes.report(false));
    expect(el).toHaveAttribute('data-reveal', 'hidden');

    act(() => fakes.report(true));
    expect(el).toHaveAttribute('data-reveal', 'shown');
    expect(fakes.disconnect).toHaveBeenCalled();
  });

  it('slides up by default', () => {
    render(<Reveal>Up</Reveal>);
    expect(screen.getByText('Up')).toHaveAttribute('data-variant', 'up');
  });

  it('still reveals under reduced motion (the CSS drops the movement, not the fade)', () => {
    fakes.setReducedMotion(true);
    render(<Reveal>Still</Reveal>);
    const el = screen.getByText('Still');
    expect(el).toHaveAttribute('data-reveal', 'hidden');
    act(() => fakes.report(true));
    expect(el).toHaveAttribute('data-reveal', 'shown');
  });

  it('leaves content visible when IntersectionObserver is missing', () => {
    delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
    render(<Reveal as="li">Item</Reveal>);
    const el = screen.getByText('Item');
    expect(el.tagName).toBe('LI');
    expect(el).toHaveAttribute('data-reveal', 'static');
  });
});
