import { screen } from '@testing-library/react-native';
import { ShoppingScreen } from '../src/screens/ShoppingScreen';
import { planResponse, renderWithState } from './fixtures';

describe('ShoppingScreen', () => {
  it('groups items by store section with prices and a total', async () => {
    await renderWithState(<ShoppingScreen />, { state: { plan: planResponse() } });
    expect(screen.getByTestId('shopping-total')).toHaveTextContent('$110.00');
    expect(screen.getByText('Produce')).toBeTruthy();
    expect(screen.getByText('Spices & oils')).toBeTruthy();
    expect(screen.getByText('2 × $3.49 · $0.70/oz')).toBeTruthy();
    expect(screen.getByText(/compare other sizes and brands/)).toBeTruthy();
    expect(screen.getByLabelText(/at \$6\.98$/)).toBeTruthy();
  });

  it('marks staples you already own', async () => {
    await renderWithState(<ShoppingScreen />, { state: { plan: planResponse() } });
    expect(screen.getByText('Already in your pantry')).toBeTruthy();
    expect(screen.getByLabelText(/at \$2\.49$/)).toBeTruthy(); // cumin is not owned
    // Owned staples don't count toward the section subtotal.
    expect(screen.getByLabelText('Spices & oils subtotal $2.49')).toBeTruthy();
  });

  it('says when prices were last updated, and when they are stale', async () => {
    await renderWithState(<ShoppingScreen />, {
      state: { plan: planResponse({ pricesStale: true }) },
    });
    expect(screen.getByText(/prices as of Dec 10/)).toBeTruthy();
    expect(screen.getByText(/some prices are from an earlier check/)).toBeTruthy();
  });

  it('asks for a plan first', async () => {
    await renderWithState(<ShoppingScreen />);
    expect(screen.getByText(/Plan a week first/)).toBeTruthy();
  });
});
