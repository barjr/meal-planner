import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { SwapScreen, withSwap } from '../src/screens/SwapScreen';
import { fakeApi, planResponse, renderWithState, swapOption } from './fixtures';
import { router, setParams } from './setup';

const options = [
  swapOption({ recipeId: 'dinner-2', name: 'Dinner 2', isCurrent: true }),
  swapOption({
    recipeId: 'tacos',
    name: 'Black bean tacos',
    budgetLeftCents: 1600,
    caloriesPlanned: 24800,
  }),
  swapOption({ recipeId: 'salmon', name: 'Lemon salmon', budgetLeftCents: -325, overBudget: true }),
];

describe('withSwap', () => {
  it('replaces one slot without touching the rest', () => {
    const sel = planResponse().selection;
    const next = withSwap(sel, 3, 'lunch', 'tacos');
    expect(next.lunch[3]).toBe('tacos');
    expect(sel.lunch[3]).toBeNull();
    expect(next.dinner).toEqual(sel.dinner);
  });
});

describe('SwapScreen', () => {
  beforeEach(() => setParams({ day: '2', meal: 'dinner' }));

  async function setup() {
    const api = fakeApi({ swapOptions: jest.fn().mockResolvedValue(options) });
    await renderWithState(<SwapScreen />, { api, state: { plan: planResponse() } });
    await screen.findByText('Black bean tacos');
    return api;
  }

  it('asks for options for the slot at the current portion scale', async () => {
    const api = await setup();
    expect(api.swapOptions).toHaveBeenCalledWith(expect.anything(), planResponse().selection, 1, {
      day: 2,
      meal: 'dinner',
    });
  });

  it('pins the totals at the top of the list, below the header', async () => {
    await setup();
    const list = screen.getByTestId('swap-list');
    expect(list.props.contentInsetAdjustmentBehavior).toBe('automatic');
    expect(within(list).getByLabelText('Plan totals')).toBeTruthy();
  });

  it('flags over-budget recipes instead of hiding them', async () => {
    await setup();
    expect(screen.getByText(/Over budget by \$3.25/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lemon salmon, over budget' })).toBeTruthy();
  });

  it('previews the new budget left and calories on the first tap', async () => {
    await setup();
    expect(screen.getByTestId('budget-left')).toHaveTextContent('$10.00');
    await fireEvent.press(screen.getByRole('button', { name: 'Black bean tacos' }));
    expect(screen.getByTestId('budget-left')).toHaveTextContent('$16.00');
    expect(screen.getByTestId('calories-planned')).toHaveTextContent('24,800');
  });

  it('swaps on the second tap and goes back', async () => {
    const api = await setup();
    const tacos = screen.getByRole('button', { name: 'Black bean tacos' });
    await fireEvent.press(tacos);
    await fireEvent.press(tacos);
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const [, selection, scale] = api.evaluatePlan.mock.calls[0]!;
    expect(selection.dinner[2]).toBe('tacos');
    expect(scale).toBe(1);
  });

  it('opens a recipe from its option', async () => {
    await setup();
    await fireEvent.press(screen.getByRole('link', { name: 'View Lemon salmon recipe' }));
    expect(router.push).toHaveBeenCalledWith('/recipe/salmon');
  });

  it('shows an error if options fail to load', async () => {
    const api = fakeApi({ swapOptions: jest.fn().mockRejectedValue(new Error('Server down')) });
    await renderWithState(<SwapScreen />, { api, state: { plan: planResponse() } });
    expect(await screen.findByText('Server down')).toBeTruthy();
  });
});
