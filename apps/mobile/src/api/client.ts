import Constants from 'expo-constants';
import type { DietTag } from '@meal-planner/core';
import type {
  CartResult,
  DiscoverRecipe,
  DiscoverSummary,
  NewRecipe,
  PlanRequest,
  PlanResponse,
  Recipe,
  RecipeDraft,
  RecipePreview,
  RecipeSummary,
  Selection,
  Store,
  SwapOption,
} from './types';

/**
 * Where the API lives. EXPO_PUBLIC_API_URL wins; in development we fall back to the
 * computer running Expo (the same host Metro serves from) on port 3000, so the app
 * works on a phone on the same Wi-Fi without configuration.
 */
export function apiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:3000`;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type FetchFn = typeof fetch;

export function createApi(baseUrl: string = apiBaseUrl(), fetchFn: FetchFn = fetch) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetchFn(`${baseUrl}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...init?.headers,
        },
      });
    } catch {
      throw new ApiError(`Can't reach the planner server at ${baseUrl}. Is it running?`, 0);
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new ApiError(body.error ?? `Request failed (${res.status})`, res.status);
    return body as T;
  }
  const post = <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) });

  return {
    findStores: (zip: string) =>
      request<{ stores: Store[] }>(`/stores?zip=${encodeURIComponent(zip)}&limit=10`).then(
        (r) => r.stores,
      ),
    /** The hand-curated Trending collection. */
    listTrending: () =>
      request<{ recipes: RecipeSummary[] }>('/recipes?trending=true').then((r) => r.recipes),
    getRecipe: (id: string) =>
      request<{ recipe: Recipe }>(`/recipes/${encodeURIComponent(id)}`).then((r) => r.recipe),

    // The user's own recipes. Import reads one pasted link; the server keeps only the
    // title, ingredients and servings, and links back to the page for the steps.
    listMyRecipes: () =>
      request<{ recipes: RecipeSummary[] }>('/recipes?origin=user').then((r) => r.recipes),
    importRecipe: (url: string) =>
      post<{ draft: RecipeDraft }>('/recipes/import', { url }).then((r) => r.draft),
    previewRecipe: (body: { locationId: string; servings: number; ingredients: string[] }) =>
      post<RecipePreview>('/recipes/preview', body),
    createRecipe: (body: NewRecipe) =>
      post<{ recipe: Recipe }>('/recipes', body).then((r) => r.recipe),
    deleteRecipe: (id: string) =>
      request<unknown>(`/recipes/${encodeURIComponent(id)}`, { method: 'DELETE' }).then(
        () => undefined,
      ),
    createPlan: (req: PlanRequest) => post<PlanResponse>('/plans', req),
    evaluatePlan: (req: PlanRequest, selection: Selection) =>
      post<PlanResponse>('/plans/evaluate', { ...req, selection }),
    swapOptions: (req: PlanRequest, selection: Selection, slot: { day: number; meal: string }) =>
      post<{ options: SwapOption[] }>('/plans/swap-options', {
        ...req,
        selection,
        slot,
      }).then((r) => r.options),
    searchRecipes: (query: string, diets: readonly DietTag[] = [], offset = 0) => {
      const params = new URLSearchParams({ query, offset: String(offset) });
      if (diets.length) params.set('diets', diets.join(','));
      return request<{ results: DiscoverSummary[]; total: number; offset: number }>(
        `/discover?${params.toString()}`,
      );
    },
    getDiscoverRecipe: (id: number) =>
      request<{ recipe: DiscoverRecipe }>(`/discover/${id}`).then((r) => r.recipe),

    // Kroger sign-in and cart. The session id is a bearer secret for our server only;
    // Kroger's own tokens never reach the phone.
    krogerConnectUrl: (returnTo: string) =>
      `${baseUrl}/kroger/connect?${new URLSearchParams({ returnTo }).toString()}`,
    exchangeKrogerCode: (code: string) =>
      post<{ sessionId: string }>('/kroger/session', { code }).then((r) => r.sessionId),
    signOutKroger: (sessionId: string) =>
      request<unknown>('/kroger/session', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sessionId}` },
      }).catch(() => undefined),
    addToCart: (sessionId: string, items: Array<{ productId: string; quantity: number }>) =>
      request<CartResult>('/cart', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionId}` },
        body: JSON.stringify({ items, modality: 'PICKUP' }),
      }),
  };
}

export type Api = ReturnType<typeof createApi>;
