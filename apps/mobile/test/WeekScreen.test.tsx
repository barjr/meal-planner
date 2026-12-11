import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { servingLabel, WeekScreen } from '../src/screens/WeekScreen';
import { EMPTY_PROFILE } from '../src/state/AppState';
import { fakeApi, planResponse, renderWithState, store } from './fixtures';
import { router } from './setup';

describe('WeekScreen', () => {
  it('drops a plan saved by an older version instead of crashing', async () => {
    // Regression: a plan saved before per-serving calories crashed the week screen.
    const old = planResponse();
    old.plan.meals = old.plan.meals.map(
      ({ caloriesPerServing: _c, servingSize: _s, ...m }) => m,
    ) as never;
    await AsyncStorage.setItem(
      'meal-planner/state/v1',
      JSON.stringify({ profile: { ...EMPTY_PROFILE, store }, plan: old }),
    );
    await renderWithState(<WeekScreen />, { state: { loaded: false } });
    expect(await screen.findByRole('button', { name: 'Plan my week' })).toBeTruthy();
  });

  it('still labels a meal whose calories per serving are missing', () => {
    expect(servingLabel({ calories: 900, servings: 2, servingSize: null } as never)).toBe(
      '1 serving = 450 cal',
    );
  });

  it('plans a week from the empty state', async () => {
    const api = fakeApi();
    await renderWithState(<WeekScreen />, { api });
    await fireEvent.press(screen.getByRole('button', { name: 'Plan my week' }));
    expect(api.createPlan).toHaveBeenCalledWith(
      expect.objectContaining({ locationId: 'MOCK-001', budgetCents: 12000 }),
    );
    expect(await screen.findByTestId('budget-left')).toHaveTextContent('$10.00');
  });

  it('shows the error when planning fails', async () => {
    const api = fakeApi({
      createPlan: jest.fn().mockRejectedValue(new Error('No breakfast recipes fit')),
    });
    await renderWithState(<WeekScreen />, { api });
    await fireEvent.press(screen.getByRole('button', { name: 'Plan my week' }));
    expect(await screen.findByText('No breakfast recipes fit')).toBeTruthy();
  });

  it('shows all 28 meals and snacks with running totals', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(screen.getAllByRole('button', { name: /Tap to swap/ })).toHaveLength(28);
    expect(screen.getByTestId('calories-planned')).toHaveTextContent('25,200');
    expect(screen.getByText('$110.00 of $120.00')).toBeTruthy();
  });

  it("shows each day's snack, who eats how many, and each person's snacks a day", async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(
      screen.getAllByText('1 serving = 285 cal · 1 apple with 2 tbsp peanut butter'),
    ).toHaveLength(7);
    expect(screen.getAllByText('Servings: Sam 2')).toHaveLength(7);
    expect(screen.getByText(/Sam: 2 snacks a day/)).toBeTruthy();
  });

  it('hides the snack when nobody needs one', async () => {
    const plan = planResponse();
    plan.plan.members = plan.plan.members.map((m) => ({ ...m, snacksPerDay: 0 }));
    plan.plan.meals = plan.plan.meals.map((m) => (m.meal === 'snack' ? { ...m, servings: 0 } : m));
    await renderWithState(<WeekScreen />, { state: { plan } });
    expect(screen.getAllByRole('button', { name: /Tap to swap/ })).toHaveLength(21);
    expect(screen.getByText(/Sam: no snacks/)).toBeTruthy();
  });

  it('says how much one serving of each meal is', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(screen.getAllByText('1 serving = 400 cal · 1 1/2 cups')).toHaveLength(7);
    expect(screen.getAllByText(/1 serving = 500 cal · 2 tacos/).length).toBeGreaterThan(7);
    expect(screen.queryByText(/servings per meal/)).toBeNull();
  });

  it('keeps the totals inside the scroll view, pinned below the header', async () => {
    // Regression: the totals bar sat outside the scroll view and showed above the
    // "This week" header on a phone.
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    const scroll = screen.getByTestId('week-scroll');
    expect(scroll.props.contentInsetAdjustmentBehavior).toBe('automatic');
    expect(scroll.props.stickyHeaderIndices).toEqual([0]);
    expect(within(scroll).getByLabelText('Plan totals')).toBeTruthy();
  });

  it('marks leftover lunches', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(
      screen.getByRole('button', { name: 'Tue lunch: Dinner 0, leftovers. Tap to swap.' }),
    ).toBeTruthy();
  });

  it('opens the swap screen for a meal', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    await fireEvent.press(screen.getByRole('button', { name: /^Wed dinner/ }));
    expect(router.push).toHaveBeenCalledWith('/swap/2/dinner');
  });

  it('flags an over-budget plan and shows planner warnings', async () => {
    const plan = planResponse({ budgetLeftCents: -450, withinBudget: false });
    plan.warnings = ['Only 5 dinner recipes fit this household, so some dinners repeat.'];
    await renderWithState(<WeekScreen />, { state: { plan } });
    expect(screen.getByText(/\$4.50 over your budget/)).toBeTruthy();
    expect(screen.getByText(/Only 5 dinner recipes/)).toBeTruthy();
    expect(screen.getByText('Over budget')).toBeTruthy();
  });

  it('sends a new user to the household tab', async () => {
    await renderWithState(<WeekScreen />, { state: { profile: EMPTY_PROFILE } });
    await fireEvent.press(screen.getByRole('button', { name: 'Set up household' }));
    expect(router.navigate).toHaveBeenCalledWith('/setup');
  });

  it('replaces the plan in place when planning a new week', async () => {
    const api = fakeApi({
      createPlan: jest.fn().mockResolvedValue(planResponse({ budgetLeftCents: 2500 })),
    });
    await renderWithState(<WeekScreen />, { api, state: { plan: planResponse() } });
    await fireEvent.press(screen.getByRole('button', { name: 'Plan a new week' }));
    await waitFor(() => expect(screen.getByTestId('budget-left')).toHaveTextContent('$25.00'));
    expect(router.push).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
