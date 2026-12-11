import { screen } from '@testing-library/react-native';
import type { Recipe } from '../src/api/types';
import { tiktokPlayerUrl, tiktokVideoId } from '../src/components/TikTokEmbed';
import { RecipeScreen } from '../src/screens/RecipeScreen';
import { fakeApi, renderWithState } from './fixtures';
import { setParams } from './setup';

const recipe: Recipe = {
  id: 'lentil-soup',
  name: 'Hearty lentil soup',
  mealType: 'lunch',
  servings: 6,
  servingSize: '1 1/2 cups',
  nutrition: { calories: 300, proteinG: 18, carbsG: 48, fatG: 4 },
  prepMinutes: 45,
  steps: ['Soften the vegetables.', 'Simmer 30 minutes.'],
  ingredients: [
    { productId: 'lentils-dry', name: 'Dry lentils, 1 lb', quantity: 454, display: '1 lb' },
  ],
  creator: {
    handle: '@cheapeats',
    profileUrl: 'https://www.tiktok.com/@cheapeats',
    videoUrl: 'https://www.tiktok.com/@cheapeats/video/7301234567890123456',
  },
  isTrending: false,
  dietTags: ['vegan'],
};

it('shows nutrition, ingredients, steps and the creator credit', async () => {
  setParams({ id: 'lentil-soup' });
  const api = fakeApi({ getRecipe: jest.fn().mockResolvedValue(recipe) });
  await renderWithState(<RecipeScreen />, { api });
  expect(await screen.findByText('Hearty lentil soup')).toBeTruthy();
  expect(api.getRecipe).toHaveBeenCalledWith('lentil-soup');
  expect(screen.getByText('Dry lentils, 1 lb')).toBeTruthy();
  expect(screen.getByText('Simmer 30 minutes.')).toBeTruthy();
  expect(screen.getByText('Vegan')).toBeTruthy();
  expect(screen.getByText('Recipe by @cheapeats')).toBeTruthy();
  expect(screen.getByText('300')).toBeTruthy();
});

it('says how much one serving is', async () => {
  setParams({ id: 'lentil-soup' });
  const api = fakeApi({ getRecipe: jest.fn().mockResolvedValue(recipe) });
  await renderWithState(<RecipeScreen />, { api });
  expect(await screen.findByText('Your serving: 1 1/2 cups · 300 cal')).toBeTruthy();
  expect(screen.getByText(/Everyone eats one serving. This recipe makes 6/)).toBeTruthy();
});

it('shows an error when the recipe cannot load', async () => {
  setParams({ id: 'nope' });
  const api = fakeApi({ getRecipe: jest.fn().mockRejectedValue(new Error('Recipe not found')) });
  await renderWithState(<RecipeScreen />, { api });
  expect(await screen.findByText('Recipe not found')).toBeTruthy();
});

it("plays the creator's video in TikTok's own embed player", async () => {
  setParams({ id: 'lentil-soup' });
  const api = fakeApi({ getRecipe: jest.fn().mockResolvedValue(recipe) });
  await renderWithState(<RecipeScreen />, { api });
  await screen.findByText('Hearty lentil soup');
  const player = screen.getByLabelText('Hearty lentil soup by @cheapeats on TikTok');
  expect(player.props.source.uri).toBe(
    'https://www.tiktok.com/player/v1/7301234567890123456?description=1&music_info=1&rel=0&autoplay=0',
  );
  expect(screen.getByRole('link', { name: 'Open in TikTok' })).toBeTruthy();
});

it('shows no player without a creator', async () => {
  setParams({ id: 'lentil-soup' });
  const api = fakeApi({ getRecipe: jest.fn().mockResolvedValue({ ...recipe, creator: null }) });
  await renderWithState(<RecipeScreen />, { api });
  await screen.findByText('Hearty lentil soup');
  expect(screen.queryByTestId('tiktok-embed')).toBeNull();
});

describe('tiktokVideoId', () => {
  it('reads the post id from a TikTok video link', () => {
    expect(tiktokVideoId('https://www.tiktok.com/@cook.it/video/7301234567890123456')).toBe(
      '7301234567890123456',
    );
    expect(tiktokVideoId('https://tiktok.com/@cook/video/7301234567890123456?lang=en')).toBe(
      '7301234567890123456',
    );
    expect(tiktokVideoId('https://vm.tiktok.com/ZMabc/')).toBeNull();
    expect(tiktokVideoId('https://evil.example/@a/video/7301234567890123456')).toBeNull();
    expect(tiktokPlayerUrl('1')).toMatch(/^https:\/\/www\.tiktok\.com\/player\/v1\/1\?/);
  });
});
