import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';
import type { Recipe, RecipePreview, Selection } from '../src/api/types';
import { MyRecipes } from '../src/components/MyRecipes';
import { AddRecipeScreen, linesOf } from '../src/screens/AddRecipeScreen';
import { RecipeScreen, weekUses } from '../src/screens/RecipeScreen';
import { EMPTY_PROFILE } from '../src/state/AppState';
import { fakeApi, planResponse, renderWithState } from './fixtures';
import { router, setParams } from './setup';

const draft = {
  name: 'Garlicky Spinach Eggs',
  servings: 2,
  ingredients: ['4 large eggs', '2 cups baby spinach', '1 tsp unicorn dust'],
  totalMinutes: 15,
  sourceUrl: 'https://kitchen.example/eggs',
  siteName: 'Example Kitchen',
};

const preview: RecipePreview = {
  ingredients: [
    {
      line: '4 large eggs',
      name: 'eggs',
      product: { id: 'eggs', name: 'Large eggs, 12 ct' },
      quantity: 4,
      skipped: false,
    },
    {
      line: '2 cups baby spinach',
      name: 'baby spinach',
      product: { id: 'spinach-baby', name: 'Baby spinach, 5 oz' },
      quantity: 58,
      skipped: false,
    },
    {
      line: '1 tsp unicorn dust',
      name: 'unicorn dust',
      product: null,
      quantity: null,
      skipped: false,
    },
  ],
  unpriced: ['1 tsp unicorn dust'],
  nutrition: { calories: 154, proteinG: 14, carbsG: 2, fatG: 10 },
  notCounted: ['1 tsp unicorn dust'],
  nutritionError: null,
};

const saved: Recipe = {
  id: 'user-garlicky-spinach-eggs-abc123',
  name: 'Garlicky Spinach Eggs',
  mealType: 'breakfast',
  servings: 2,
  nutrition: { calories: 154, proteinG: 14, carbsG: 2, fatG: 10 },
  prepMinutes: 15,
  steps: [],
  ingredients: [
    { productId: 'eggs', name: 'Large eggs, 12 ct', quantity: 4, display: '4 large eggs' },
  ],
  creator: null,
  isTrending: false,
  dietTags: ['vegetarian'],
  origin: 'user',
  link: { url: 'https://kitchen.example/eggs', siteName: 'Example Kitchen' },
  nutritionEstimated: true,
  unpricedIngredients: ['1 tsp unicorn dust'],
};

describe('AddRecipeScreen', () => {
  it('imports a link, checks ingredients at the store and saves without steps', async () => {
    const api = fakeApi({
      importRecipe: jest.fn().mockResolvedValue(draft),
      previewRecipe: jest.fn().mockResolvedValue(preview),
      createRecipe: jest.fn().mockResolvedValue(saved),
    });
    await renderWithState(<AddRecipeScreen />, { api });

    await fireEvent.changeText(
      screen.getByLabelText('Recipe link'),
      'https://kitchen.example/eggs',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByDisplayValue('Garlicky Spinach Eggs')).toBeTruthy();
    expect(api.importRecipe).toHaveBeenCalledWith('https://kitchen.example/eggs');
    expect(screen.getByText(/Imported from Example Kitchen/)).toBeTruthy();
    // An imported recipe's steps stay on the original page.
    expect(screen.queryByLabelText('Steps')).toBeNull();

    await fireEvent.press(screen.getByRole('radio', { name: 'Breakfast' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Check ingredients' }));
    expect(await screen.findByText('Baby spinach, 5 oz')).toBeTruthy();
    expect(api.previewRecipe).toHaveBeenCalledWith({
      locationId: 'MOCK-001',
      servings: 2,
      ingredients: draft.ingredients,
    });
    expect(screen.getByText('Not found')).toBeTruthy();
    expect(screen.getByText(/About 154 cal a serving/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Save recipe' }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/recipe/${saved.id}`));
    expect(api.createRecipe).toHaveBeenCalledWith({
      locationId: 'MOCK-001',
      name: 'Garlicky Spinach Eggs',
      mealType: 'breakfast',
      servings: 2,
      prepMinutes: 15,
      ingredients: draft.ingredients,
      steps: [],
      link: { url: draft.sourceUrl, siteName: draft.siteName },
    });
  });

  it('saves a hand-written recipe with steps and the calories entered', async () => {
    const api = fakeApi({ createRecipe: jest.fn().mockResolvedValue({ ...saved, link: null }) });
    await renderWithState(<AddRecipeScreen />, { api });
    const save = screen.getByRole('button', { name: 'Save recipe' });
    expect(save.props.accessibilityState.disabled).toBe(true);

    await fireEvent.changeText(screen.getByLabelText('Recipe name'), 'Rice bowl');
    await fireEvent.changeText(screen.getByLabelText('Ingredients'), '2 cups rice\n\n1 onion\n');
    await fireEvent.changeText(screen.getByLabelText('Steps'), 'Cook rice.\nTop it.');
    await fireEvent.changeText(screen.getByLabelText('Calories per serving'), 'abc');
    expect(screen.getByText('Enter a whole number from 1 to 3000.')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Save recipe' }).props.accessibilityState.disabled,
    ).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('Calories per serving'), '450');
    await fireEvent.press(screen.getByRole('button', { name: 'Save recipe' }));
    await waitFor(() => expect(api.createRecipe).toHaveBeenCalled());
    expect(api.createRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Rice bowl',
        mealType: 'dinner',
        servings: 4,
        ingredients: ['2 cups rice', '1 onion'],
        steps: ['Cook rice.', 'Top it.'],
        link: null,
        nutrition: { calories: 450 },
      }),
    );
  });

  it('shows why an import failed', async () => {
    const api = fakeApi({
      importRecipe: jest.fn().mockRejectedValue(new Error("That page doesn't publish recipe data")),
    });
    await renderWithState(<AddRecipeScreen />, { api });
    await fireEvent.changeText(screen.getByLabelText('Recipe link'), 'https://e.com/x');
    await fireEvent.press(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText("That page doesn't publish recipe data")).toBeTruthy();
  });

  it('asks for a store first', async () => {
    await renderWithState(<AddRecipeScreen />, {
      state: { profile: { ...EMPTY_PROFILE, store: null } },
    });
    expect(screen.getByText(/Choose your Kroger store/)).toBeTruthy();
  });

  it('reads one ingredient per non-empty line', () => {
    expect(linesOf(' a \n\n b\n')).toEqual(['a', 'b']);
  });
});

describe('RecipeScreen for a user recipe', () => {
  it('links to the original page for the steps and flags what is not priced', async () => {
    setParams({ id: saved.id });
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithState(<RecipeScreen />, {
      api: fakeApi({ getRecipe: jest.fn().mockResolvedValue(saved) }),
    });
    const link = await screen.findByRole('link', { name: 'View full recipe on Example Kitchen' });
    await fireEvent.press(link);
    expect(openURL).toHaveBeenCalledWith('https://kitchen.example/eggs');
    expect(screen.queryByText('Steps')).toBeNull();
    expect(screen.getByText(/estimated from the ingredients/)).toBeTruthy();
    expect(screen.getByText(/not on the shopping list: 1 tsp unicorn dust/)).toBeTruthy();
    expect(screen.getByText('My recipe')).toBeTruthy();
  });

  it('deletes after a confirmation', async () => {
    setParams({ id: saved.id });
    const api = fakeApi({ getRecipe: jest.fn().mockResolvedValue(saved) });
    await renderWithState(<RecipeScreen />, { api });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await fireEvent.press(await screen.findByRole('button', { name: 'Delete recipe' }));
    expect(api.deleteRecipe).not.toHaveBeenCalled();
    const [cancel, del] = alert.mock.calls[0]![2]!;
    expect(cancel!.style).toBe('cancel');
    expect(del).toMatchObject({ text: 'Delete', style: 'destructive' });
    await act(() => del!.onPress?.());
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(api.deleteRecipe).toHaveBeenCalledWith(saved.id);
  });

  it('will not delete a recipe the week uses', async () => {
    setParams({ id: saved.id });
    const plan = planResponse();
    plan.selection.breakfast[2] = saved.id;
    await renderWithState(<RecipeScreen />, {
      api: fakeApi({ getRecipe: jest.fn().mockResolvedValue(saved) }),
      state: { plan },
    });
    expect(await screen.findByText(/Swap it out before deleting it/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete recipe' })).toBeNull();
  });

  it('offers no delete for curated recipes', async () => {
    setParams({ id: 'x' });
    await renderWithState(<RecipeScreen />, {
      api: fakeApi({
        getRecipe: jest.fn().mockResolvedValue({ ...saved, origin: 'curated', link: null }),
      }),
    });
    await screen.findByText('Garlicky Spinach Eggs');
    expect(screen.queryByRole('button', { name: 'Delete recipe' })).toBeNull();
  });

  it('finds a recipe anywhere in the week', () => {
    const sel: Selection = planResponse().selection;
    expect(weekUses(sel, 'apple-pb')).toBe(true);
    expect(weekUses(sel, 'nope')).toBe(false);
    expect(weekUses(null, 'apple-pb')).toBe(false);
  });
});

describe('MyRecipes', () => {
  it('lists the user’s recipes and opens the add screen', async () => {
    const api = fakeApi({
      listMyRecipes: jest.fn().mockResolvedValue([
        {
          id: saved.id,
          name: saved.name,
          mealType: 'breakfast',
          servings: 2,
          servingSize: null,
          calories: 154,
          prepMinutes: 15,
          dietTags: [],
          isTrending: false,
          creatorHandle: null,
          origin: 'user',
        },
      ]),
    });
    await renderWithState(<MyRecipes />, { api });
    await fireEvent.press(await screen.findByRole('button', { name: `Open ${saved.name}` }));
    expect(router.push).toHaveBeenCalledWith(`/recipe/${saved.id}`);
    expect(screen.getByText('Breakfast · 154 cal a serving')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a recipe' }));
    expect(router.push).toHaveBeenCalledWith('/add-recipe');
  });
});
