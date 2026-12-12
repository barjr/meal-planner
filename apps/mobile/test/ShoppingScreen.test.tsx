import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { PlanResponse } from '../src/api/types';
import { ShoppingScreen } from '../src/screens/ShoppingScreen';
import { fakeApi, planResponse, renderWithState } from './fixtures';

/** The fixture plan priced again with spinach on hand: $6.98 back in the budget. */
function withSpinachOnHand(): PlanResponse {
  const res = planResponse({ costCents: 11000 - 698, budgetLeftCents: 1000 + 698 });
  res.plan.shoppingList.totalCents = 11000 - 698;
  const spinach = res.plan.shoppingList.sections[0]!.lines[0]!;
  Object.assign(spinach, { unitPriceCents: 0, lineTotalCents: 0, pricePerUnit: null });
  return res;
}

const haveSpinach = () => screen.getByRole('checkbox', { name: 'I have Baby spinach, 5 oz' });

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

  it('shows how much of the budget is left', async () => {
    await renderWithState(<ShoppingScreen />, { state: { plan: planResponse() } });
    expect(screen.getByTestId('budget-left')).toHaveTextContent(
      '$10.00 left in your $120.00 budget',
    );
  });

  it('lets you mark an item you already have, and gives its cost back', async () => {
    const api = fakeApi({ evaluatePlan: jest.fn().mockResolvedValue(withSpinachOnHand()) });
    const plan = planResponse();
    await renderWithState(<ShoppingScreen />, { api, state: { plan } });
    expect(haveSpinach()).not.toBeChecked();

    await fireEvent.press(haveSpinach());

    expect(haveSpinach()).toBeChecked();
    expect(api.evaluatePlan).toHaveBeenCalledWith(
      expect.objectContaining({ onHand: ['spinach'] }),
      plan.selection,
    );
    await waitFor(() =>
      expect(screen.getByTestId('budget-left')).toHaveTextContent(
        '$16.98 left in your $120.00 budget · 1 item you already have',
      ),
    );
    expect(screen.getByTestId('shopping-total')).toHaveTextContent('$103.02');
    expect(screen.getByText('You have this · not in your total')).toBeTruthy();
    expect(screen.getByLabelText('Baby spinach, 5 oz, already have it')).toBeTruthy();
    expect(screen.getByLabelText('Produce subtotal $0.00')).toBeTruthy();
    // It leaves the Kroger cart too: only cumin is left to buy.
    expect(screen.getByRole('button', { name: 'Add 1 item to Kroger cart' })).toBeTruthy();
    expect(screen.getByText(/Estimated total · 1 item$/)).toBeTruthy();
  });

  it('takes the item off the total right away, before the new prices arrive', async () => {
    const api = fakeApi({ evaluatePlan: jest.fn(() => new Promise<PlanResponse>(() => {})) });
    await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
    await fireEvent.press(haveSpinach());
    expect(screen.getByTestId('shopping-total')).toHaveTextContent('$103.02');
  });

  it('puts an item back on the list when you unmark it', async () => {
    const api = fakeApi({ evaluatePlan: jest.fn().mockResolvedValue(planResponse()) });
    await renderWithState(<ShoppingScreen />, {
      api,
      state: { plan: withSpinachOnHand(), onHand: ['spinach'] },
    });
    expect(haveSpinach()).toBeChecked();
    await fireEvent.press(haveSpinach());
    expect(haveSpinach()).not.toBeChecked();
    expect(api.evaluatePlan).toHaveBeenCalledWith(
      expect.objectContaining({ onHand: [] }),
      expect.anything(),
    );
    await waitFor(() => expect(screen.getByLabelText(/at \$6\.98$/)).toBeTruthy());
    expect(screen.getByTestId('shopping-total')).toHaveTextContent('$110.00');
  });

  it('undoes the mark and says so when the plan cannot be priced again', async () => {
    const api = fakeApi({ evaluatePlan: jest.fn().mockRejectedValue(new Error('Offline')) });
    await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
    await fireEvent.press(haveSpinach());
    expect(await screen.findByText("Couldn't update the list: Offline")).toBeTruthy();
    expect(haveSpinach()).not.toBeChecked();
    expect(screen.getByTestId('shopping-total')).toHaveTextContent('$110.00');
  });

  it('keeps only the latest answer when you tap quickly', async () => {
    let answerFirst: (r: PlanResponse) => void = () => {};
    const evaluatePlan = jest
      .fn()
      .mockImplementationOnce(() => new Promise<PlanResponse>((r) => (answerFirst = r)))
      .mockResolvedValueOnce(planResponse());
    const api = fakeApi({ evaluatePlan });
    await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
    await fireEvent.press(haveSpinach()); // mark
    await fireEvent.press(haveSpinach()); // and unmark before the first answer
    await act(async () => answerFirst(withSpinachOnHand()));
    expect(haveSpinach()).not.toBeChecked();
    expect(screen.getByTestId('budget-left')).toHaveTextContent(/^\$10\.00 left in/);
  });

  it('does not offer "I have this" for staples already in the pantry', async () => {
    await renderWithState(<ShoppingScreen />, { state: { plan: planResponse() } });
    expect(screen.queryByRole('checkbox', { name: 'I have Iodized salt' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'I have Ground cumin' })).toBeTruthy();
  });

  it('asks for a plan first', async () => {
    await renderWithState(<ShoppingScreen />);
    expect(screen.getByText(/Plan a week first/)).toBeTruthy();
  });
});
