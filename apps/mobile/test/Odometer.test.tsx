import { render, screen } from '@testing-library/react-native';
import { Odometer } from '../src/components/Odometer';

/** Rolling digits are hidden from accessibility, so count them with hidden elements included. */
const columns = () => screen.getAllByText('5', { includeHiddenElements: true }).length;

describe('Odometer', () => {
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

  it('updates to the new value and adds a column when the number grows', async () => {
    const { rerender } = await render(<Odometer testID="total" value="$9.99" />);
    await rerender(<Odometer testID="total" value="$10.00" />);
    expect(screen.getByTestId('total')).toHaveTextContent('$10.00');
    expect(columns()).toBe(4);
  });
});
