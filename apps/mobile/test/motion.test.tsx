import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated, Text } from 'react-native';
import { FadeIn, GrowBar, STAGGER_MS, staggerDelay } from '../src/components/motion';

describe('motion', () => {
  let timing: jest.SpyInstance;

  beforeEach(() => {
    timing = jest.spyOn(Animated, 'timing');
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => jest.restoreAllMocks());

  it('staggers items, then lets long lists enter together', () => {
    expect(staggerDelay(0, 100)).toBe(100);
    expect(staggerDelay(2, 100)).toBe(100 + 2 * STAGGER_MS);
    expect(staggerDelay(40)).toBe(staggerDelay(8));
  });

  it('fades content in on the native driver, after its delay', async () => {
    await render(
      <FadeIn delay={90}>
        <Text>Hello</Text>
      </FadeIn>,
    );
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1, delay: 90, useNativeDriver: true }),
    );
  });

  it('grows a bar to its fill, and follows changes', async () => {
    const { rerender } = await render(<GrowBar fill={1} />);
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1, useNativeDriver: true }),
    );
    await rerender(<GrowBar fill={0} />);
    expect(timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0 }),
    );
  });

  it("doesn't move anything when Reduce Motion is on", async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { rerender } = await render(<GrowBar fill={0} />);
    await act(async () => {}); // let the Reduce Motion check resolve
    timing.mockClear();
    await rerender(<GrowBar fill={1} />);
    expect(timing).not.toHaveBeenCalled();
  });
});
