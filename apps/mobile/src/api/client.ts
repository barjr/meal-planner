import Constants from 'expo-constants';
import type { PlanRequest, PlanResponse, Recipe, Selection, Store, SwapOption } from './types';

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
    getRecipe: (id: string) =>
      request<{ recipe: Recipe }>(`/recipes/${encodeURIComponent(id)}`).then((r) => r.recipe),
    createPlan: (req: PlanRequest) => post<PlanResponse>('/plans', req),
    evaluatePlan: (req: PlanRequest, selection: Selection, portionScale: number) =>
      post<PlanResponse>('/plans/evaluate', { ...req, selection, portionScale }),
    swapOptions: (
      req: PlanRequest,
      selection: Selection,
      portionScale: number,
      slot: { day: number; meal: string },
    ) =>
      post<{ options: SwapOption[] }>('/plans/swap-options', {
        ...req,
        selection,
        portionScale,
        slot,
      }).then((r) => r.options),
  };
}

export type Api = ReturnType<typeof createApi>;
