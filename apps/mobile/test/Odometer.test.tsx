import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { Odometer } from '../src/components/Odometer';

/** Rolling digits are hidden from accessibility, so count them with hidden elements included. */
const columns = () => screen.getAllByText('5', { includeHiddenElements: true }).length;

describe('Odometer', () => {
  let timing: jest.SpyInstance;

  beforeEach(() => {
    timing = jest.spyOn(Animated, 'timing');
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => jest.restoreAllMocks());

  it('gives tests and screen readers the plain value', async () => {
    await render(<Odometer testID="total" value="$14.62" />);
    expect(screen.getByTestId('total')).toHaveTextContent('$14.62');
    expect(screen.getByText('$14.62')).toBeTruthy();
    // The rolling copies of each digit are not exposed.
    expect(screen.queryByText('4')).toBeNull();
  });

  it('draws one rolling column per digit and keeps symbols still', async () => {
    await render(<Odometer value="$9.99" />);
    expect(columns()).toBe(3);
    expect(screen.getAllByText('$', { includeHiddenElements: true })).toHaveLength(1);
  });

  it('adds a column when the number grows', async () => {
    const { rerender } = await render(<Odometer testID="total" value="$9.99" />);
    await rerender(<Odometer testID="total" value="$10.00" />);
    expect(screen.getByTestId('total')).toHaveTextContent('$10.00');
    expect(columns()).toBe(4);
  });

  it('rolls only the digits that changed, on the native driver', async () => {
    const { rerender } = await render(<Odometer value="1,200" style={{ lineHeight: 20 }} />);
    timing.mockClear();
    await rerender(<Odometer value="1,500" style={{ lineHeight: 20 }} />);
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: -5 * 20, useNativeDriver: true }),
    );
  });

  it('jumps straight to the new value when Reduce Motion is on', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { rerender } = await render(<Odometer value="1,200" />);
    await act(async () => {}); // let the Reduce Motion check resolve
    timing.mockClear();
    await rerender(<Odometer value="1,500" />);
    expect(timing).not.toHaveBeenCalled();
  });
});
