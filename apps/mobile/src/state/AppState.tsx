import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type ReactNode,
} from 'react';
import { createApi, type Api } from '../api/client';
import type { Member, PlanRequest, PlanResponse, Store } from '../api/types';

/** The single local profile (no accounts in v1) plus the current plan. */
export interface Profile {
  budgetCents: number;
  members: Member[];
  zip: string;
  store: Store | null;
  ownedStaples: string[];
}

export interface State {
  loaded: boolean;
  profile: Profile;
  plan: PlanResponse | null;
}

export const EMPTY_PROFILE: Profile = {
  budgetCents: 12000,
  members: [{ name: 'Me', dailyCalories: 2000, restrictions: [] }],
  zip: '',
  store: null,
  ownedStaples: ['salt', 'black-pepper', 'olive-oil'],
};

type Action =
  | { type: 'loaded'; profile: Profile | null; plan: PlanResponse | null }
  | { type: 'saveProfile'; profile: Profile }
  | { type: 'setPlan'; plan: PlanResponse | null };

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded':
      return { loaded: true, profile: action.profile ?? state.profile, plan: action.plan };
    case 'saveProfile':
      // A changed household or store makes the old plan meaningless.
      return { ...state, profile: action.profile, plan: null };
    case 'setPlan':
      return { ...state, plan: action.plan };
  }
}

const STORAGE_KEY = 'meal-planner/state/v1';

/**
 * Whether a saved plan has the shape this version of the app shows. Plans saved by an
 * older version (with no per-serving calories, or before snacks) are dropped
 * on load, so the week screen asks to plan again instead of crashing.
 */
export function isCurrentPlan(plan: unknown): plan is PlanResponse {
  const p = plan as PlanResponse | null;
  return (
    !!p?.plan &&
    Array.isArray(p.selection?.snack) &&
    p.plan.members.every((m) => typeof m.snacksPerDay === 'number') &&
    Array.isArray(p.plan.meals) &&
    p.plan.meals.every((m) => typeof m.caloriesPerServing === 'number') &&
    Array.isArray(p.plan.shoppingList?.sections)
  );
}

interface AppContextValue {
  state: State;
  api: Api;
  saveProfile(profile: Profile): void;
  setPlan(plan: PlanResponse | null): void;
  planRequest(): PlanRequest;
}

const AppContext = createContext<AppContextValue | null>(null);

export function isProfileComplete(p: Profile): boolean {
  return p.store !== null && p.members.length > 0 && p.budgetCents > 0;
}

export function AppStateProvider({
  children,
  api: injectedApi,
  initialState,
}: {
  children: ReactNode;
  api?: Api;
  initialState?: Partial<State>;
}) {
  const api = useMemo(() => injectedApi ?? createApi(), [injectedApi]);
  const [state, dispatch] = useReducer(reducer, {
    loaded: initialState?.loaded ?? false,
    profile: initialState?.profile ?? EMPTY_PROFILE,
    plan: initialState?.plan ?? null,
  });

  useEffect(() => {
    if (state.loaded) return;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Partial<State>) : {};
        dispatch({
          type: 'loaded',
          profile: saved.profile ?? null,
          plan: isCurrentPlan(saved.plan) ? saved.plan : null,
        });
      })
      .catch(() => dispatch({ type: 'loaded', profile: null, plan: null }));
  }, [state.loaded]);

  useEffect(() => {
    if (!state.loaded) return;
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ profile: state.profile, plan: state.plan }),
    ).catch(() => {});
  }, [state]);

  const planRequest = useCallback((): PlanRequest => {
    const { profile } = state;
    if (!profile.store) throw new Error('Choose a store first');
    return {
      locationId: profile.store.locationId,
      budgetCents: profile.budgetCents,
      members: profile.members,
      ownedStaples: profile.ownedStaples,
    };
  }, [state]);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      api,
      saveProfile: (profile) => dispatch({ type: 'saveProfile', profile }),
      setPlan: (plan) => dispatch({ type: 'setPlan', plan }),
      planRequest,
    }),
    [state, api, planRequest],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppStateProvider');
  return ctx;
}
