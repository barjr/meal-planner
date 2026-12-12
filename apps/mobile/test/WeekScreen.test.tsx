import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import {
  newSeed,
  sameMeals,
  servingLabel,
  todayIndex,
  weekDates,
  WeekScreen,
} from '../src/screens/WeekScreen';
import { EMPTY_PROFILE } from '../src/state/AppState';
import { fakeApi, planResponse, renderWithState, store } from './fixtures';
import { router } from './setup';

describe('todayIndex', () => {
  it('counts the plan days from Monday', () => {
    expect(todayIndex(new Date(2026, 11, 14))).toBe(0); // Monday
    expect(todayIndex(new Date(2026, 11, 17))).toBe(3); // Thursday
    expect(todayIndex(new Date(2026, 11, 20))).toBe(6); // Sunday
  });

  it("lists this week's dates from Monday, across a month end", () => {
    const dates = weekDates(new Date(2026, 11, 31)); // Thursday
    expect(dates.map((d) => d.getDate())).toEqual([28, 29, 30, 31, 1, 2, 3]);
  });
});

describe('WeekScreen', () => {
  // Pretend today is Monday, so the screen opens on the plan's first day.
  beforeEach(() => jest.spyOn(Date.prototype, 'getDay').mockReturnValue(1));
  afterEach(() => jest.restoreAllMocks());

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

  it("shows only today's meals and snack, with running totals for the week", async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(screen.getByText(/^Monday,/)).toBeTruthy();
    expect(
      screen.getByRole('tab', { name: /^Show Monday \d+, today$/, selected: true }),
    ).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Tap to swap/ })).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: /^Mon / })).toHaveLength(4);
    expect(screen.getByTestId('calories-planned')).toHaveTextContent('25,200');
    expect(screen.getByText('$110.00 of $120.00 spent')).toBeTruthy();
  });

  it("shows each day's snack, who eats how many, and each person's snacks a day", async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(
      screen.getAllByText('1 serving = 285 cal · 1 apple with 2 tbsp peanut butter'),
    ).toHaveLength(1);
    expect(screen.getAllByText('Servings: Sam 2')).toHaveLength(1);
    expect(screen.getByText(/Sam: 2 snacks a day/)).toBeTruthy();
  });

  it('hides the snack when nobody needs one', async () => {
    const plan = planResponse();
    plan.plan.members = plan.plan.members.map((m) => ({ ...m, snacksPerDay: 0 }));
    plan.plan.meals = plan.plan.meals.map((m) => (m.meal === 'snack' ? { ...m, servings: 0 } : m));
    await renderWithState(<WeekScreen />, { state: { plan } });
    expect(screen.getAllByRole('button', { name: /Tap to swap/ })).toHaveLength(3);
    expect(screen.getByText(/Sam: no snacks/)).toBeTruthy();
  });

  it('says how much one serving of each meal is', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(screen.getByText('1 serving = 400 cal · 1 1/2 cups')).toBeTruthy();
    expect(screen.getByText(/1 serving = 500 cal · 2 tacos/)).toBeTruthy();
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

  it('opens on today and switches days with the day buttons', async () => {
    jest.spyOn(Date.prototype, 'getDay').mockReturnValue(4); // Thursday
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(screen.getByText(/^Thursday,/)).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
    // Today stays marked after picking another day.
    expect(screen.getByRole('tab', { name: /Thursday \d+, today$/ })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Thu / })).toHaveLength(4);
    await fireEvent.press(screen.getByRole('tab', { name: /^Show Saturday / }));
    expect(screen.getByText(/^Saturday,/)).toBeTruthy();
    expect(screen.queryByText(/^Thursday,/)).toBeNull();
    expect(screen.queryByText('Today')).toBeNull();
    expect(screen.getByRole('tab', { name: /Thursday \d+, today$/ })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Sat / })).toHaveLength(4);
    expect(screen.queryAllByRole('button', { name: /^Thu / })).toHaveLength(0);
  });

  it('marks leftover lunches', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    await fireEvent.press(screen.getByRole('tab', { name: /^Show Tuesday / }));
    expect(
      screen.getByRole('button', { name: 'Tue lunch: Dinner 0, leftovers. Tap to swap.' }),
    ).toBeTruthy();
  });

  it('opens the swap screen for a meal', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    await fireEvent.press(screen.getByRole('tab', { name: /^Show Wednesday / }));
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

  it('asks before planning a new week, and keeps the week on Cancel', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const api = fakeApi();
    await renderWithState(<WeekScreen />, { api, state: { plan: planResponse() } });
    await fireEvent.press(screen.getByRole('button', { name: 'Plan a new week' }));
    expect(alert).toHaveBeenCalledWith('Plan a new week?', expect.any(String), expect.any(Array));
    const buttons = alert.mock.calls[0]![2]!;
    expect(buttons.map((b) => b.style)).toEqual(['cancel', 'destructive']);
    buttons[0]!.onPress?.();
    expect(api.createPlan).not.toHaveBeenCalled();
  });

  it('replaces the plan in place when planning a new week', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const api = fakeApi({
      createPlan: jest.fn().mockResolvedValue(planResponse({ budgetLeftCents: 2500 })),
    });
    await renderWithState(<WeekScreen />, { api, state: { plan: planResponse() } });
    await fireEvent.press(screen.getByRole('button', { name: 'Plan a new week' }));
    await act(() => alert.mock.calls[0]![2]![1]!.onPress?.());
    expect(api.createPlan).toHaveBeenCalledWith(
      expect.objectContaining({ seed: expect.any(Number) }),
    );
    await waitFor(() => expect(screen.getByTestId('budget-left')).toHaveTextContent('$25.00'));
    expect(router.push).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('asks for a different combination each time, with a new seed', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    const createPlan = jest.fn().mockResolvedValue(planResponse({ budgetLeftCents: 2500 }));
    const random = jest.spyOn(Math, 'random').mockReturnValueOnce(0.25).mockReturnValueOnce(0.75);
    await renderWithState(<WeekScreen />, { api: fakeApi({ createPlan }), state: { plan: null } });
    await fireEvent.press(screen.getByRole('button', { name: 'Plan my week' }));
    await waitFor(() => expect(createPlan).toHaveBeenCalledTimes(1));
    await fireEvent.press(await screen.findByRole('button', { name: 'Plan a new week' }));
    await waitFor(() => expect(createPlan).toHaveBeenCalledTimes(3));
    const seeds = createPlan.mock.calls.map(([req]) => req.seed);
    expect(new Set(seeds).size).toBe(seeds.length);
    random.mockRestore();
  });

  it('tries once more when the new seed lands on the same meals', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    const same = planResponse();
    const different = planResponse({ budgetLeftCents: 2500 });
    different.selection = { ...different.selection, dinner: [...different.selection.dinner] };
    different.selection.dinner[0] = 'something-else';
    const createPlan = jest.fn().mockResolvedValueOnce(same).mockResolvedValueOnce(different);
    await renderWithState(<WeekScreen />, {
      api: fakeApi({ createPlan }),
      state: { plan: planResponse() },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Plan a new week' }));
    await waitFor(() => expect(screen.getByTestId('budget-left')).toHaveTextContent('$25.00'));
    expect(createPlan).toHaveBeenCalledTimes(2);
  });
});

describe('newSeed and sameMeals', () => {
  it('makes whole, non-negative seeds the API accepts', () => {
    for (let i = 0; i < 50; i++) {
      const seed = newSeed();
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(2 ** 31);
    }
  });

  it('compares every slot of two weeks', () => {
    const a = planResponse().selection;
    expect(sameMeals(a, structuredClone(a))).toBe(true);
    const b = structuredClone(a);
    b.snack[6] = 'other';
    expect(sameMeals(a, b)).toBe(false);
  });
});
