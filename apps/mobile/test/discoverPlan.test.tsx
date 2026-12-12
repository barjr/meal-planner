import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { DiscoverRecipe } from '../src/api/types';
import { DiscoverRecipeScreen } from '../src/screens/DiscoverRecipeScreen';
import { WeekScreen } from '../src/screens/WeekScreen';
import { EMPTY_PROFILE, reducer, toSaved, type State } from '../src/state/AppState';
import {
  discoverRecipeId,
  hasDiscoverRecipes,
  placeRecipe,
  recipeHref,
  spoonacularIdOf,
} from '../src/state/discoverPlan';
import { resetFavoritesForTests } from '../src/state/favorites';
import { fakeApi, planResponse, renderWithState, store } from './fixtures';
import { router, setParams } from './setup';

const STORAGE_KEY = 'meal-planner/state/v1';

const pasta: DiscoverRecipe = {
  id: 715538,
  title: 'Bruschetta pasta',
  image: null,
  servings: 4,
  readyInMinutes: 35,
  caloriesPerServing: 512,
  ingredients: ['1 lb penne'],
  steps: ['Boil the pasta.'],
  sourceName: 'Example Kitchen',
  sourceUrl: 'https://example.com/bruschetta-pasta',
  diets: [],
};

/** The fixture week with a Discover dinner on Wednesday. */
function withDiscoverDinner() {
  const res = planResponse();
  const id = discoverRecipeId('dinner', 715538);
  res.selection.dinner[2] = id;
  res.plan.meals = res.plan.meals.map((m) =>
    m.day === 2 && m.meal === 'dinner' ? { ...m, recipeId: id, name: 'Bruschetta pasta' } : m,
  );
  return res;
}

beforeEach(async () => {
  resetFavoritesForTests();
  await AsyncStorage.clear();
  jest.spyOn(Date.prototype, 'getDay').mockReturnValue(1); // Monday
});
afterEach(() => jest.restoreAllMocks());

describe('discover plan ids', () => {
  it('reads and links Discover recipes', () => {
    const id = discoverRecipeId('lunch', 42);
    expect(id).toBe('spoonacular:lunch:42');
    expect(spoonacularIdOf(id)).toBe(42);
    expect(spoonacularIdOf('oatmeal')).toBeNull();
    expect(recipeHref(id)).toBe('/discover/42');
    expect(recipeHref('oatmeal')).toBe('/recipe/oatmeal');
  });

  it('places a recipe in one meal, replacing leftovers', () => {
    const before = planResponse().selection;
    const after = placeRecipe(before, 1, 'lunch', 'x');
    expect(before.lunch[1]).toBeNull();
    expect(after.lunch[1]).toBe('x');
    expect(after.dinner).toEqual(before.dinner);
    expect(hasDiscoverRecipes(before)).toBe(false);
    expect(hasDiscoverRecipes(withDiscoverDinner().selection)).toBe(true);
  });
});

describe('saving a week with Discover recipes', () => {
  const setup = { onboarded: true, onboarding: null, onHand: [] };
  const base: State = { loaded: true, profile: { ...EMPTY_PROFILE, store }, plan: null, ...setup };

  it('keeps only the recipe ids on the phone', () => {
    const plan = withDiscoverDinner();
    expect(toSaved({ ...base, plan })).toEqual({
      profile: base.profile,
      plan: null,
      selection: plan.selection,
      ...setup,
    });
    const ours = planResponse();
    expect(toSaved({ ...base, plan: ours })).toEqual({
      profile: base.profile,
      plan: ours,
      ...setup,
    });
    // A week still waiting to be priced again stays saved.
    expect(toSaved({ ...base, pendingSelection: plan.selection })).toEqual({
      profile: base.profile,
      plan: null,
      selection: plan.selection,
      ...setup,
    });
  });

  it('clears a pending week when a plan arrives or the household changes', () => {
    const pending = { ...base, pendingSelection: withDiscoverDinner().selection };
    expect(reducer(pending, { type: 'setPlan', plan: planResponse() }).pendingSelection).toBeNull();
    expect(
      reducer(pending, { type: 'saveProfile', profile: base.profile }).pendingSelection,
    ).toBeNull();
  });

  it('prices the saved week again when the app opens', async () => {
    const plan = withDiscoverDinner();
    plan.notPriced = [
      { recipeId: plan.selection.dinner[2]!, name: 'Bruschetta pasta', ingredients: ['saffron'] },
    ];
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        profile: { ...EMPTY_PROFILE, store },
        plan: null,
        selection: plan.selection,
      }),
    );
    const api = fakeApi({ evaluatePlan: jest.fn().mockResolvedValue(plan) });
    await renderWithState(<WeekScreen />, { api, state: { loaded: false } });
    await screen.findByText(/Not in the total for Bruschetta pasta: saffron/);
    expect(api.evaluatePlan).toHaveBeenCalledWith(
      expect.objectContaining({ locationId: store.locationId }),
      plan.selection,
    );
    await fireEvent.press(screen.getByRole('tab', { name: /^Show Wednesday / }));
    expect(screen.getByText('Discover')).toBeTruthy();
    // Still saved as ids only.
    await waitFor(async () => {
      const saved = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!);
      expect(saved.plan).toBeNull();
      expect(saved.selection).toEqual(plan.selection);
    });
  });

  it('offers to try again when the saved week can not be priced', async () => {
    const plan = withDiscoverDinner();
    const api = fakeApi({
      evaluatePlan: jest
        .fn()
        .mockRejectedValueOnce(new Error("Today's recipe search limit is used up."))
        .mockResolvedValueOnce(plan),
    });
    await renderWithState(<WeekScreen />, {
      api,
      state: { pendingSelection: plan.selection },
    });
    expect(await screen.findByText("Couldn't update your week")).toBeTruthy();
    expect(screen.getByText("Today's recipe search limit is used up.")).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Spent this week')).toBeTruthy();
  });
});

describe('Add to my week', () => {
  async function open(state: Partial<State> = { plan: planResponse() }) {
    setParams({ id: '715538' });
    const api = fakeApi({
      getDiscoverRecipe: jest.fn().mockResolvedValue(pasta),
      evaluatePlan: jest.fn().mockResolvedValue(withDiscoverDinner()),
    });
    await renderWithState(<DiscoverRecipeScreen />, { api, state });
    await screen.findByText('Bruschetta pasta');
    return api;
  }

  it('asks for a plan first', async () => {
    await open({ plan: null });
    expect(screen.getByText(/Plan your week first/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add to my week' })).toBeNull();
  });

  it('puts the recipe in the chosen day and meal and goes to the week', async () => {
    const api = await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to my week' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Tue' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Lunch' }));
    // Tuesday's lunch in the fixture is leftovers.
    expect(screen.getByText('Replaces leftovers.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to Tue lunch' }));
    const selection = api.evaluatePlan.mock.calls[0]![1];
    expect(selection.lunch[1]).toBe('spoonacular:lunch:715538');
    expect(selection.dinner).toEqual(planResponse().selection.dinner);
    expect(router.navigate).toHaveBeenCalledWith('/week');
  });

  it('shows why the recipe could not be added', async () => {
    const api = await open();
    api.evaluatePlan.mockRejectedValueOnce(
      new Error(`"Bruschetta pasta" doesn't fit this household's diets.`),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Add to my week' }));
    expect(screen.getByText('Replaces Dinner 0.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to Mon dinner' }));
    expect(await screen.findByText(/doesn't fit this household's diets/)).toBeTruthy();
  });
});
