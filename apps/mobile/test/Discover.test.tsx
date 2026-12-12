import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Keyboard, Linking } from 'react-native';
import type { DiscoverRecipe } from '../src/api/types';
import { DiscoverRecipeScreen } from '../src/screens/DiscoverRecipeScreen';
import { DiscoverScreen, SPOONACULAR_URL } from '../src/screens/DiscoverScreen';
import { EMPTY_PROFILE } from '../src/state/AppState';
import { FAVORITES_KEY, resetFavoritesForTests } from '../src/state/favorites';
import { fakeApi, renderWithState } from './fixtures';
import { router, setParams } from './setup';

const pasta: DiscoverRecipe = {
  id: 715538,
  title: 'Bruschetta pasta',
  image: 'https://img/715538.jpg',
  servings: 4,
  readyInMinutes: 35,
  caloriesPerServing: 512,
  ingredients: ['1 lb penne', '4 roma tomatoes, diced'],
  steps: ['Boil the pasta.', 'Toss with tomatoes.'],
  sourceName: 'Example Kitchen',
  sourceUrl: 'https://example.com/bruschetta-pasta',
  diets: ['vegetarian'],
};

beforeEach(async () => {
  resetFavoritesForTests();
  await AsyncStorage.clear();
});

describe('DiscoverScreen', () => {
  const vegetarianHousehold = {
    ...EMPTY_PROFILE,
    members: [{ name: 'Sam', dailyCalories: 2000, restrictions: ['vegetarian' as const] }],
  };

  it("searches with the household's diets and opens a result", async () => {
    const api = fakeApi({
      searchRecipes: jest.fn().mockResolvedValue({
        results: [{ id: 715538, title: 'Bruschetta pasta', image: null }],
        total: 1,
        offset: 0,
      }),
    });
    await renderWithState(<DiscoverScreen />, {
      api,
      state: { profile: { ...vegetarianHousehold, store: null } },
    });
    await fireEvent.changeText(screen.getByLabelText('Search recipes'), 'pasta');
    await fireEvent(screen.getByLabelText('Search recipes'), 'submitEditing');
    expect(api.searchRecipes).toHaveBeenCalledWith('pasta', ['vegetarian'], 0);
    expect(await screen.findByText('1 recipes found')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Open Bruschetta pasta' }));
    expect(router.push).toHaveBeenCalledWith('/discover/715538');
  });

  it('puts the keyboard away on search and clears the search', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    const api = fakeApi({
      searchRecipes: jest.fn().mockResolvedValue({
        results: [{ id: 715538, title: 'Bruschetta pasta', image: null }],
        total: 1,
        offset: 0,
      }),
    });
    await renderWithState(<DiscoverScreen />, { api });
    expect(screen.getByTestId('discover-list').props.keyboardDismissMode).toBe('on-drag');
    const input = screen.getByLabelText('Search recipes');
    await fireEvent.changeText(input, 'pasta');
    await fireEvent(input, 'submitEditing');
    expect(dismiss).toHaveBeenCalled();
    expect(await screen.findByText('1 recipes found')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByLabelText('Search recipes').props.value).toBe('');
    expect(screen.getByText('Saved recipes')).toBeTruthy();
    dismiss.mockRestore();
  });

  it('can search without the diet filter', async () => {
    const api = fakeApi();
    await renderWithState(<DiscoverScreen />, {
      api,
      state: { profile: { ...vegetarianHousehold, store: null } },
    });
    await fireEvent(screen.getByLabelText("Match your household's diets"), 'valueChange', false);
    await fireEvent.changeText(screen.getByLabelText('Search recipes'), 'soup');
    await fireEvent(screen.getByLabelText('Search recipes'), 'submitEditing');
    expect(api.searchRecipes).toHaveBeenCalledWith('soup', [], 0);
    expect(await screen.findByText('No recipes matched. Try another search.')).toBeTruthy();
  });

  it('searches again when the diet switch changes with results on screen', async () => {
    const api = fakeApi();
    await renderWithState(<DiscoverScreen />, {
      api,
      state: { profile: { ...vegetarianHousehold, store: null } },
    });
    await fireEvent.changeText(screen.getByLabelText('Search recipes'), 'soup');
    await fireEvent(screen.getByLabelText('Search recipes'), 'submitEditing');
    await screen.findByText('No recipes matched. Try another search.');
    await fireEvent(screen.getByLabelText("Match your household's diets"), 'valueChange', false);
    await waitFor(() => expect(api.searchRecipes).toHaveBeenLastCalledWith('soup', [], 0));
    expect(api.searchRecipes).toHaveBeenCalledTimes(2);
  });

  it('shows saved recipes before a search, and the server error when search fails', async () => {
    await AsyncStorage.setItem(
      FAVORITES_KEY,
      JSON.stringify([{ id: 1, title: 'Saved soup', image: null }]),
    );
    const api = fakeApi({
      searchRecipes: jest.fn().mockRejectedValue(new Error('Recipe discovery is not set up yet.')),
    });
    await renderWithState(<DiscoverScreen />, { api });
    expect(await screen.findByText('Saved soup')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Search recipes'), 'soup');
    await fireEvent(screen.getByLabelText('Search recipes'), 'submitEditing');
    expect(await screen.findByText('Recipe discovery is not set up yet.')).toBeTruthy();
  });

  it('shows the Trending collection before a search and opens a recipe', async () => {
    const api = fakeApi({
      listTrending: jest.fn().mockResolvedValue([
        {
          id: 'black-bean-tacos',
          name: 'Black bean tacos',
          mealType: 'dinner',
          servings: 4,
          servingSize: '2 tacos',
          calories: 480,
          prepMinutes: 20,
          dietTags: ['vegan'],
          isTrending: true,
          creatorHandle: '@cheapeats',
        },
      ]),
    });
    await renderWithState(<DiscoverScreen />, { api });
    expect(await screen.findByText('Trending on TikTok')).toBeTruthy();
    expect(screen.getByText('by @cheapeats · 480 cal a serving')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Open Black bean tacos by @cheapeats' }),
    );
    expect(router.push).toHaveBeenCalledWith('/recipe/black-bean-tacos');
  });

  it('hides the Trending collection while it is empty', async () => {
    await renderWithState(<DiscoverScreen />);
    await screen.findByText('Saved recipes');
    expect(screen.queryByText('Trending on TikTok')).toBeNull();
  });

  it('links back to spoonacular', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithState(<DiscoverScreen />);
    await fireEvent.press(screen.getByText('Recipe search powered by spoonacular'));
    expect(open).toHaveBeenCalledWith(SPOONACULAR_URL);
  });
});

describe('DiscoverRecipeScreen', () => {
  async function setup() {
    setParams({ id: '715538' });
    const api = fakeApi({ getDiscoverRecipe: jest.fn().mockResolvedValue(pasta) });
    await renderWithState(<DiscoverRecipeScreen />, { api });
    await screen.findByText('Bruschetta pasta');
    return api;
  }

  it('shows the serving, ingredients, steps and source credit', async () => {
    const api = await setup();
    expect(api.getDiscoverRecipe).toHaveBeenCalledWith(715538);
    expect(screen.getByText('1 serving = 512 cal · makes 4 · 35 min')).toBeTruthy();
    expect(screen.getByText('• 1 lb penne')).toBeTruthy();
    expect(screen.getByText('2. Toss with tomatoes.')).toBeTruthy();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await fireEvent.press(screen.getByRole('link', { name: 'Recipe from Example Kitchen' }));
    expect(open).toHaveBeenCalledWith('https://example.com/bruschetta-pasta');
  });

  it('saves only the id, title and image', async () => {
    await setup();
    await fireEvent.press(screen.getByRole('button', { name: '☆ Save recipe' }));
    expect(screen.getByRole('button', { name: '★ Saved' })).toBeTruthy();
    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem(FAVORITES_KEY))!)).toEqual([
        { id: 715538, title: 'Bruschetta pasta', image: 'https://img/715538.jpg' },
      ]),
    );
  });

  it('shows the error when the recipe cannot load', async () => {
    setParams({ id: '9' });
    const api = fakeApi({
      getDiscoverRecipe: jest.fn().mockRejectedValue(new Error('Recipe not found')),
    });
    await renderWithState(<DiscoverRecipeScreen />, { api });
    expect(await screen.findByText('Recipe not found')).toBeTruthy();
  });
});
