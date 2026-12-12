import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import type { PlanResponse } from '../src/api/types';
import { dayTitle, quickAddErrors, TodayScreen } from '../src/screens/TodayScreen';
import { AppStateProvider, EMPTY_PROFILE } from '../src/state/AppState';
import {
  dayKey,
  entriesFor,
  FoodLogProvider,
  LOG_STORAGE_KEY,
  pruned,
  targetsFor,
  totalsFor,
  useFoodLog,
  type LogEntry,
} from '../src/state/foodLog';
import { fakeApi, planResponse, store } from './fixtures';

const WEDNESDAY = new Date(2026, 11, 16, 12, 0); // plan day 2
const n = (calories: number, proteinG = 0, carbsG = 0, fatG = 0) => ({
  calories,
  proteinG,
  carbsG,
  fatG,
});
const entry = (o: Partial<LogEntry>): LogEntry => ({
  id: Math.random().toString(36),
  date: '2026-12-16',
  member: 'Sam',
  name: 'Toast',
  servings: 1,
  nutrition: n(200, 8, 30, 4),
  loggedAt: '2026-12-16T08:00:00.000Z',
  ...o,
});

describe('food log helpers', () => {
  it('keys days in local time', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it("totals one person's day, scaled by servings", () => {
    const es = [
      entry({}),
      entry({ servings: 2, nutrition: n(150, 10, 5, 8) }),
      entry({ member: 'Alex' }),
      entry({ date: '2026-12-15' }),
    ];
    expect(totalsFor(es, '2026-12-16', 'Sam')).toEqual(n(500, 28, 40, 20));
    expect(totalsFor(es, '2026-12-17', 'Sam')).toEqual(n(0));
  });

  it("lists a person's entries for a day in the order they were logged", () => {
    const es = [
      entry({ name: 'Lunch', loggedAt: '2026-12-16T12:00:00.000Z' }),
      entry({ name: 'Breakfast', loggedAt: '2026-12-16T08:00:00.000Z' }),
      entry({ name: 'Other', member: 'Alex' }),
    ];
    expect(entriesFor(es, '2026-12-16', 'Sam').map((e) => e.name)).toEqual(['Breakfast', 'Lunch']);
  });

  it('keeps 90 days of history', () => {
    const es = [entry({ date: '2026-09-17' }), entry({ date: '2026-09-16' })];
    expect(pruned(es, WEDNESDAY).map((e) => e.date)).toEqual(['2026-09-17']);
  });

  it('uses goal targets, or calories alone without a goal', () => {
    expect(targetsFor({ name: 'Sam', dailyCalories: 2000, restrictions: [] })).toEqual({
      calories: 2000,
    });
    expect(
      targetsFor({ name: 'Sam', dailyCalories: 2000, restrictions: [], goal: { goal: 'cutting' } }),
    ).toEqual({ calories: 1600, proteinG: 140, carbsG: 140, fatG: 53 });
  });

  it('validates a quick-add entry', () => {
    const ok = { name: 'Latte', calories: '190', proteinG: '10', carbsG: '', fatG: '7.5' };
    expect(quickAddErrors(ok)).toEqual([]);
    expect(quickAddErrors({ ...ok, name: ' ' })).toEqual(['Name what you ate.']);
    expect(quickAddErrors({ ...ok, calories: '' })).toEqual(['Enter calories from 0 to 5,000.']);
    expect(quickAddErrors({ ...ok, calories: '1e3' })).toEqual(['Enter calories from 0 to 5,000.']);
    expect(quickAddErrors({ ...ok, proteinG: '-4' })).toEqual([
      'Protein must be 0 to 1,000 g, or left blank.',
    ]);
  });

  it('titles the day', () => {
    expect(dayTitle(WEDNESDAY)).toBe('Wednesday, Dec 16');
  });
});

describe('FoodLogProvider', () => {
  function Probe() {
    const { loaded, entries, add } = useFoodLog();
    return (
      <Text
        testID="probe"
        onPress={() =>
          add({ date: '2026-12-16', member: 'Sam', name: 'Egg', servings: 1, nutrition: n(70) })
        }
      >
        {loaded ? entries.map((e) => e.name).join(',') : 'loading'}
      </Text>
    );
  }

  beforeEach(() => AsyncStorage.clear());

  it('loads saved entries, dropping anything malformed or too old', async () => {
    jest.useFakeTimers({ now: WEDNESDAY, advanceTimers: true });
    await AsyncStorage.setItem(
      LOG_STORAGE_KEY,
      JSON.stringify([
        entry({ name: 'Kept' }),
        { bogus: true },
        entry({ name: 'Old', date: '2026-01-01' }),
      ]),
    );
    await render(
      <FoodLogProvider>
        <Probe />
      </FoodLogProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('probe').props.children).toBe('Kept'));
    jest.useRealTimers();
  });

  it('saves what is added', async () => {
    await render(
      <FoodLogProvider>
        <Probe />
      </FoodLogProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('probe').props.children).toBe(''));
    await act(async () => fireEvent.press(screen.getByTestId('probe')));
    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem(LOG_STORAGE_KEY))!)[0].name).toBe('Egg'),
    );
  });

  it('starts empty when storage is corrupt', async () => {
    await AsyncStorage.setItem(LOG_STORAGE_KEY, '{not json');
    await render(
      <FoodLogProvider>
        <Probe />
      </FoodLogProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('probe').props.children).toBe(''));
  });
});

describe('TodayScreen', () => {
  beforeEach(() => jest.useFakeTimers({ now: WEDNESDAY, advanceTimers: true }));
  afterEach(() => jest.useRealTimers());

  /** The fixture plan with per-serving macros on every meal. */
  function planWithNutrition(): PlanResponse {
    const p = planResponse();
    p.plan.meals = p.plan.meals.map((m) => ({
      ...m,
      nutritionPerServing: n(m.caloriesPerServing, 20, 40, 10),
    }));
    return p;
  }

  const household = {
    ...EMPTY_PROFILE,
    store,
    members: [
      { name: 'Sam', dailyCalories: 2000, restrictions: [], goal: { goal: 'cutting' as const } },
      { name: 'Alex', dailyCalories: 1800, restrictions: [] },
    ],
  };

  async function renderToday({
    plan = planWithNutrition(),
    entries = [] as LogEntry[],
    api = fakeApi(),
  } = {}) {
    await render(
      <AppStateProvider api={api} initialState={{ loaded: true, profile: household, plan }}>
        <FoodLogProvider initialEntries={entries}>
          <TodayScreen />
        </FoodLogProvider>
      </AppStateProvider>,
    );
    return api;
  }

  it("shows today's targets from the goal, and only calories without one", async () => {
    await renderToday({ entries: [entry({})] });
    expect(screen.getByText('Wednesday, Dec 16')).toBeTruthy();
    expect(screen.getByLabelText("Sam's calories today: 200 of 1,600 cal")).toBeTruthy();
    expect(screen.getByLabelText("Sam's protein today: 8 of 140 g")).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Alex' }));
    expect(screen.getByLabelText("Alex's calories today: 0 of 1,800 cal")).toBeTruthy();
    expect(screen.queryByLabelText(/Alex's protein today/)).toBeNull();
    expect(screen.getByText(/Pick a goal on the Household tab/)).toBeTruthy();
  });

  it("logs one of today's planned meals in one tap", async () => {
    await renderToday();
    // Wednesday is day 2 of the plan.
    await fireEvent.press(screen.getByRole('button', { name: 'Log Dinner 2 for Sam' }));
    expect(screen.getByLabelText("Sam's calories today: 500 of 1,600 cal")).toBeTruthy();
    expect(screen.getByText('Logged')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log another Dinner 2 for Sam' })).toBeTruthy();
  });

  it("logs the person's snack servings for the snack", async () => {
    await renderToday();
    // Sam eats 2 snacks a day in the fixture plan.
    await fireEvent.press(
      screen.getByRole('button', { name: 'Log Apple with peanut butter for Sam' }),
    );
    expect(screen.getByText(/· 2 servings$/)).toBeTruthy();
    expect(screen.getByLabelText("Sam's protein today: 40 of 140 g")).toBeTruthy();
  });

  it("fetches a recipe's macros for a plan saved before meals carried them", async () => {
    const api = fakeApi({
      getRecipe: jest.fn().mockResolvedValue({ nutrition: n(500, 35, 50, 15) }),
    });
    await renderToday({ plan: planResponse(), api });
    await fireEvent.press(screen.getByRole('button', { name: 'Log Dinner 2 for Sam' }));
    await waitFor(() =>
      expect(screen.getByLabelText("Sam's protein today: 35 of 140 g")).toBeTruthy(),
    );
    expect(api.getRecipe).toHaveBeenCalledWith('dinner-2');
  });

  it('says so when that fetch fails, and logs nothing', async () => {
    const api = fakeApi({ getRecipe: jest.fn().mockRejectedValue(new Error('Offline')) });
    await renderToday({ plan: planResponse(), api });
    await fireEvent.press(screen.getByRole('button', { name: 'Log Dinner 2 for Sam' }));
    expect(await screen.findByText("Couldn't log Dinner 2: Offline")).toBeTruthy();
    expect(screen.getByText('Nothing logged yet.')).toBeTruthy();
  });

  it('quick-adds anything else, with blank macros as zero', async () => {
    await renderToday();
    await fireEvent.changeText(screen.getByLabelText('What you ate'), 'Latte');
    await fireEvent.changeText(screen.getByLabelText('Calories eaten'), '190');
    await fireEvent.changeText(screen.getByLabelText('Protein eaten'), '10');
    await fireEvent.press(screen.getByRole('button', { name: "Add to Sam's day" }));
    expect(screen.getByText('Latte')).toBeTruthy();
    expect(screen.getByLabelText("Sam's protein today: 10 of 140 g")).toBeTruthy();
    expect(screen.getByLabelText('What you ate').props.value).toBe('');
  });

  it('shows what is wrong with a quick-add entry instead of adding it', async () => {
    await renderToday();
    await fireEvent.press(screen.getByRole('button', { name: "Add to Sam's day" }));
    expect(screen.getByText('Name what you ate.')).toBeTruthy();
    expect(screen.getByText('Nothing logged yet.')).toBeTruthy();
  });

  it('removes an entry', async () => {
    await renderToday({ entries: [entry({ name: 'Toast' })] });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Toast' }));
    expect(screen.getByText('Nothing logged yet.')).toBeTruthy();
    expect(screen.getByLabelText("Sam's calories today: 0 of 1,600 cal")).toBeTruthy();
  });

  it("keeps each person's log separate", async () => {
    await renderToday({
      entries: [entry({ name: 'Toast' }), entry({ name: 'Bagel', member: 'Alex' })],
    });
    expect(screen.getByText('Toast')).toBeTruthy();
    expect(screen.queryByText('Bagel')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Alex' }));
    expect(screen.getByText('Bagel')).toBeTruthy();
  });

  it('works without a plan', async () => {
    await renderToday({ plan: null as unknown as PlanResponse });
    expect(screen.queryByText("From today's plan")).toBeNull();
    expect(screen.getByRole('button', { name: "Add to Sam's day" })).toBeTruthy();
  });
});
