import { act, render, screen } from '@testing-library/react';

import { Reveal } from '@/components/ui/reveal';

type Callback = (entries: Array<{ isIntersecting: boolean }>) => void;

let callback: Callback | undefined;
const disconnect = jest.fn();

function mockMatchMedia(reduce: boolean) {
  window.matchMedia = jest.fn().mockReturnValue({ matches: reduce }) as never;
}

beforeEach(() => {
  callback = undefined;
  disconnect.mockClear();
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = jest.fn(
    (cb: Callback) => {
      callback = cb;
      return { observe: jest.fn(), disconnect };
    },
  );
  mockMatchMedia(false);
});

describe('Reveal', () => {
  it('hides content until it scrolls into view, then shows it once', () => {
    render(<Reveal delay={120}>Hello</Reveal>);
    const el = screen.getByText('Hello');
    expect(el).toHaveAttribute('data-reveal', 'hidden');
    expect(el).toHaveClass('opacity-0');
    expect(el).toHaveStyle({ transitionDelay: '120ms' });

    act(() => callback?.([{ isIntersecting: false }]));
    expect(el).toHaveAttribute('data-reveal', 'hidden');

    act(() => callback?.([{ isIntersecting: true }]));
    expect(el).toHaveAttribute('data-reveal', 'shown');
    expect(el).not.toHaveClass('opacity-0');
    expect(disconnect).toHaveBeenCalled();
  });

  it('never hides content for people who prefer reduced motion', () => {
    mockMatchMedia(true);
    render(<Reveal>Still</Reveal>);
    expect(screen.getByText('Still')).toHaveAttribute('data-reveal', 'static');
    expect(window.IntersectionObserver).not.toHaveBeenCalled();
  });

  it('leaves content visible when IntersectionObserver is missing', () => {
    delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
    render(<Reveal as="li">Item</Reveal>);
    const el = screen.getByText('Item');
    expect(el.tagName).toBe('LI');
    expect(el).toHaveAttribute('data-reveal', 'static');
  });
});
