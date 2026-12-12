import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { optionSummary, SwapScreen, withSwap } from '../src/screens/SwapScreen';
import { fakeApi, planResponse, renderWithState, swapOption } from './fixtures';
import { router, screenOptions, setParams } from './setup';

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

describe('optionSummary', () => {
  const now = { budgetLeftCents: 1000, caloriesPlanned: 25000 };
  const base = { isCurrent: false, overBudget: false, caloriesPlanned: 25000 };

  it('says what an option saves or costs against the current choice', () => {
    expect(optionSummary({ ...base, budgetLeftCents: 1059, caloriesPlanned: 25040 }, now)).toBe(
      'Saves $0.59 · +40 cal',
    );
    expect(optionSummary({ ...base, budgetLeftCents: 901, caloriesPlanned: 23800 }, now)).toBe(
      'Costs $0.99 more · −1,200 cal',
    );
    expect(optionSummary({ ...base, budgetLeftCents: 1000 }, now)).toBe(
      'Same cost · same calories',
    );
  });

  it('leads with how far over budget an option goes', () => {
    expect(
      optionSummary(
        { ...base, overBudget: true, budgetLeftCents: -325, caloriesPlanned: 25100 },
        now,
      ),
    ).toBe('Over budget by $3.25 · +100 cal');
  });

  it('still says when an over-budget option is the cheaper way to be over', () => {
    const over = { budgetLeftCents: -500, caloriesPlanned: 25000 };
    expect(optionSummary({ ...base, overBudget: true, budgetLeftCents: -200 }, over)).toBe(
      'Over budget by $2.00 · saves $3.00 · same calories',
    );
  });

  it('adds the change in protein when the household has goals', () => {
    const withProtein = { ...now, proteinPlanned: 600 };
    expect(
      optionSummary({ ...base, budgetLeftCents: 1000, proteinPlanned: 640 }, withProtein),
    ).toBe('Same cost · same calories · +40 g protein this week');
    expect(
      optionSummary({ ...base, budgetLeftCents: 1000, proteinPlanned: 590 }, withProtein),
    ).toBe('Same cost · same calories · −10 g protein this week');
    // Without goals there is nothing to compare against.
    expect(optionSummary({ ...base, budgetLeftCents: 1000, proteinPlanned: 640 }, now)).toBe(
      'Same cost · same calories',
    );
  });

  it('names the current choice', () => {
    expect(optionSummary({ ...base, isCurrent: true, budgetLeftCents: 1000 }, now)).toBe(
      'In your week now',
    );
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

  it('asks for options for the slot', async () => {
    const api = await setup();
    expect(api.swapOptions).toHaveBeenCalledWith(expect.anything(), planResponse().selection, {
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
    expect(
      screen.getByRole('button', { name: 'Lemon salmon: Over budget by $3.25 · same calories' }),
    ).toBeTruthy();
  });

  it('previews the new budget left and calories on the first tap', async () => {
    await setup();
    expect(screen.getByTestId('budget-left')).toHaveTextContent('$10.00');
    await fireEvent.press(screen.getByRole('button', { name: /^Black bean tacos:/ }));
    expect(screen.getByTestId('budget-left')).toHaveTextContent('$16.00');
    expect(screen.getByTestId('calories-planned')).toHaveTextContent('24,800');
    expect(screen.getByText('+$6.00 vs. now')).toBeTruthy();
  });

  it('names the meal being swapped in the header', async () => {
    await setup();
    expect(screenOptions().title).toBe('Wednesday dinner');
  });

  it('falls back to a plain title for a day that is not in the week', async () => {
    setParams({ day: '9', meal: 'dinner' });
    await renderWithState(<SwapScreen />, { state: { plan: null } });
    expect(screenOptions().title).toBe('Swap a meal');
  });

  it('reads each option with how it changes the week', async () => {
    await setup();
    expect(
      screen.getByRole('button', { name: 'Black bean tacos: Saves $6.00 · −400 cal' }),
    ).toBeTruthy();
  });

  it('shows each option against the current choice', async () => {
    await setup();
    expect(screen.getByText('Saves $6.00 · −400 cal')).toBeTruthy();
  });

  it('previews on a tap and swaps only with the Swap button', async () => {
    const api = await setup();
    const tacos = screen.getByRole('button', { name: /^Black bean tacos:/ });
    await fireEvent.press(tacos);
    await fireEvent.press(tacos);
    expect(api.evaluatePlan).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Swap to Black bean tacos' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const [, selection] = api.evaluatePlan.mock.calls[0]!;
    expect(selection.dinner[2]).toBe('tacos');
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
