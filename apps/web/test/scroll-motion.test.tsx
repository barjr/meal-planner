import { act, render } from '@testing-library/react';

import { HeroPhones } from '@/components/site/hero-phones';
import { SmoothScroll } from '@/components/ui/smooth-scroll';
import { ScrollProgress } from '@/components/ui/scroll-progress';

import { installFakes } from './helpers/observer';

const lenisInstances: Array<{ destroy: jest.Mock }> = [];
jest.mock('lenis', () =>
  jest.fn().mockImplementation(() => {
    const instance = { destroy: jest.fn() };
    lenisInstances.push(instance);
    return instance;
  }),
);

let fakes: ReturnType<typeof installFakes>;

beforeEach(() => {
  fakes = installFakes();
  lenisInstances.length = 0;
  window.scrollY = 0;
});

afterEach(() => jest.restoreAllMocks());

function scrollTo(y: number) {
  window.scrollY = y;
  act(() => {
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('HeroPhones', () => {
  function renderPhones() {
    const { container } = render(
      <HeroPhones>
        <div data-scroll-motion="phone-front" />
        <div data-scroll-motion="drift-up" />
      </HeroPhones>,
    );
    return Array.from(container.querySelectorAll<HTMLElement>('[data-scroll-motion]'));
  }

  it('moves its pieces with transforms only, in proportion to scroll', () => {
    const [front, drift] = renderPhones();
    expect(front.style.transform).toBe('translate3d(0px, 0px, 0) rotate(0deg)');

    scrollTo(350);
    expect(front.style.transform).toBe('translate3d(25px, -20px, 0) rotate(2deg)');
    expect(drift.style.transform).toBe('translate3d(0, -45px, 0)');

    scrollTo(5000);
    expect(drift.style.transform).toBe('translate3d(0, -90px, 0)');
  });

  it('stays still under reduced motion', () => {
    fakes.setReducedMotion(true);
    const [front] = renderPhones();
    scrollTo(350);
    expect(front.style.transform).toBe('');
  });
});

describe('ScrollProgress', () => {
  it('fills with the share of the page scrolled', () => {
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    const { getByTestId } = render(<ScrollProgress />);
    expect(getByTestId('scroll-progress').style.transform).toBe('scaleX(0)');
    scrollTo(250);
    expect(getByTestId('scroll-progress').style.transform).toBe('scaleX(0.25)');
  });
});

describe('SmoothScroll', () => {
  it('starts Lenis and cleans it up', () => {
    const { unmount } = render(<SmoothScroll />);
    expect(lenisInstances).toHaveLength(1);
    unmount();
    expect(lenisInstances[0].destroy).toHaveBeenCalled();
  });

  it('keeps native scrolling under reduced motion', () => {
    fakes.setReducedMotion(true);
    render(<SmoothScroll />);
    expect(lenisInstances).toHaveLength(0);
  });
});
