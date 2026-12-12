type Entry = { isIntersecting: boolean };
type Callback = (entries: Entry[]) => void;

/**
 * Replaces IntersectionObserver and matchMedia with controllable fakes.
 * `enter()` reports every observed element as in view and flushes the animation frame
 * that the reveal waits for.
 */
export function installFakes() {
  const callbacks: Callback[] = [];
  const disconnect = jest.fn();
  const observer = jest.fn((cb: Callback) => {
    callbacks.push(cb);
    return { observe: jest.fn(), disconnect };
  });
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = observer;

  const setReducedMotion = (reduce: boolean) => {
    window.matchMedia = jest.fn().mockReturnValue({
      matches: reduce,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }) as never;
  };
  setReducedMotion(false);

  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    cb(performance.now() + 10_000);
    return 0;
  });

  return {
    observer,
    disconnect,
    setReducedMotion,
    report: (isIntersecting: boolean) => callbacks.forEach((cb) => cb([{ isIntersecting }])),
  };
}
