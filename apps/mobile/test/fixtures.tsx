import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import type { Api } from '../src/api/client';
import type { PlanResponse, Store, SwapOption } from '../src/api/types';
import { AppStateProvider, EMPTY_PROFILE, type State } from '../src/state/AppState';

export const store: Store = {
  locationId: 'MOCK-001',
  name: 'Kroger Marketplace',
  chain: 'KROGER',
  address: { line1: '100 Main St', city: 'Cincinnati', state: 'OH', zipCode: '45202' },
};

const days = [0, 1, 2, 3, 4, 5, 6];

export function planResponse(overrides: Partial<PlanResponse['plan']> = {}): PlanResponse {
  return {
    selection: {
      breakfast: days.map(() => 'oatmeal'),
      lunch: ['soup', null, 'soup', null, 'soup', null, 'soup'],
      dinner: days.map((d) => `dinner-${d}`),
      snack: days.map(() => 'apple-pb'),
    },
    warnings: [],
    plan: {
      costCents: 11000,
      budgetCents: 12000,
      budgetLeftCents: 1000,
      withinBudget: true,
      caloriesPlanned: 25200,
      calorieTarget: 25200,
      members: [{ name: 'Sam', snacksPerDay: 2, plannedCalories: 12600, targetCalories: 12600 }],
      wasteCents: 300,
      meals: days.flatMap((d) => [
        {
          day: d,
          meal: 'breakfast' as const,
          recipeId: 'oatmeal',
          name: 'Oatmeal',
          isLeftover: false,
          servings: 2,
          calories: 800,
          caloriesPerServing: 400,
          servingSize: '1 1/2 cups',
        },
        d % 2 === 1
          ? {
              day: d,
              meal: 'lunch' as const,
              recipeId: `dinner-${d - 1}`,
              name: `Dinner ${d - 1}`,
              isLeftover: true,
              servings: 2,
              calories: 1000,
              caloriesPerServing: 500,
              servingSize: '2 tacos',
            }
          : {
              day: d,
              meal: 'lunch' as const,
              recipeId: 'soup',
              name: 'Lentil soup',
              isLeftover: false,
              servings: 2,
              calories: 600,
              caloriesPerServing: 300,
              servingSize: '1 1/2 cups',
            },
        {
          day: d,
          meal: 'dinner' as const,
          recipeId: `dinner-${d}`,
          name: `Dinner ${d}`,
          isLeftover: false,
          servings: 2,
          calories: 1000,
          caloriesPerServing: 500,
          servingSize: '2 tacos',
        },
        {
          day: d,
          meal: 'snack' as const,
          recipeId: 'apple-pb',
          name: 'Apple with peanut butter',
          isLeftover: false,
          servings: 2,
          calories: 570,
          caloriesPerServing: 285,
          servingSize: '1 apple with 2 tbsp peanut butter',
        },
      ]),
      shoppingList: {
        totalCents: 11000,
        sections: [
          {
            section: 'produce',
            lines: [
              {
                productId: 'spinach',
                name: 'Baby spinach, 5 oz',
                section: 'produce',
                quantityUsed: 200,
                packages: 2,
                unitPriceCents: 349,
                pricePerUnit: { cents: 69.8, per: 'oz' as const },
                lineTotalCents: 698,
                isStaple: false,
                usedBy: ['x'],
              },
            ],
          },
          {
            section: 'spices-oils',
            lines: [
              {
                productId: 'salt',
                name: 'Iodized salt',
                section: 'spices-oils',
                quantityUsed: 3,
                packages: 1,
                unitPriceCents: 0,
                pricePerUnit: null,
                lineTotalCents: 0,
                isStaple: true,
                usedBy: ['x'],
              },
              {
                productId: 'cumin',
                name: 'Ground cumin',
                section: 'spices-oils',
                quantityUsed: 3,
                packages: 1,
                unitPriceCents: 249,
                pricePerUnit: null,
                lineTotalCents: 249,
                isStaple: true,
                usedBy: ['x'],
              },
            ],
          },
        ],
      },
      pricesAsOf: '2026-12-10T12:00:00.000Z',
      pricesStale: false,
      ...overrides,
    },
  };
}

export function swapOption(
  o: Partial<SwapOption> & Pick<SwapOption, 'recipeId' | 'name'>,
): SwapOption {
  return {
    costCents: 11000,
    budgetLeftCents: 1000,
    overBudget: false,
    caloriesPlanned: 25200,
    scoreDelta: 0,
    isCurrent: false,
    ...o,
  };
}

export function fakeApi(overrides: Partial<Api> = {}): jest.Mocked<Api> {
  return {
    findStores: jest.fn().mockResolvedValue([store]),
    getRecipe: jest.fn(),
    listMyRecipes: jest.fn().mockResolvedValue([]),
    importRecipe: jest.fn(),
    previewRecipe: jest.fn(),
    createRecipe: jest.fn(),
    deleteRecipe: jest.fn().mockResolvedValue(undefined),
    createPlan: jest.fn().mockResolvedValue(planResponse()),
    evaluatePlan: jest.fn().mockResolvedValue(planResponse()),
    swapOptions: jest.fn().mockResolvedValue([]),
    listTrending: jest.fn().mockResolvedValue([]),
    searchRecipes: jest.fn().mockResolvedValue({ results: [], total: 0, offset: 0 }),
    getDiscoverRecipe: jest.fn(),
    krogerConnectUrl: jest.fn(
      (returnTo: string) => `http://api/kroger/connect?returnTo=${returnTo}`,
    ),
    exchangeKrogerCode: jest.fn().mockResolvedValue('session-1'),
    signOutKroger: jest.fn().mockResolvedValue(undefined),
    addToCart: jest.fn().mockResolvedValue({
      added: 2,
      packages: 3,
      skipped: [],
      modality: 'PICKUP',
      cartUrl: 'https://www.kroger.com/cart',
    }),
    ...overrides,
  } as jest.Mocked<Api>;
}

export async function renderWithState(
  ui: ReactElement,
  { api = fakeApi(), state = {} }: { api?: Api; state?: Partial<State> } = {},
) {
  const utils = await render(
    <AppStateProvider
      api={api}
      initialState={{ loaded: true, profile: { ...EMPTY_PROFILE, store }, plan: null, ...state }}
    >
      {ui}
    </AppStateProvider>,
  );
  return { ...utils, api };
}
