import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import { createApi, type Api } from '../api/client';
import type { Member, PlanRequest, PlanResponse, Selection, Store } from '../api/types';
import { hasDiscoverRecipes } from './discoverPlan';

/** The single local profile (no accounts in v1) plus the current plan. */
export interface Profile {
  budgetCents: number;
  members: Member[];
  zip: string;
  store: Store | null;
  ownedStaples: string[];
}

/** First-launch setup in progress: the step shown and the answers so far. */
export interface Onboarding {
  step: number;
  draft: Profile;
}

export interface State {
  loaded: boolean;
  profile: Profile;
  plan: PlanResponse | null;
  /** Whether first-launch setup was finished or skipped; until then it opens first. */
  onboarded: boolean;
  /** Setup in progress, saved so it resumes where it left off. */
  onboarding: Onboarding | null;
  /**
   * A saved week with Discover recipes, waiting to be priced again. Spoonacular's terms
   * don't let us keep their recipe data on the phone, so such a week is saved as its
   * recipe ids only and re-priced each time the app opens.
   */
  pendingSelection?: Selection | null;
  /** Why re-pricing that week failed, so the week screen can offer to try again. */
  restoreError?: string | null;
  /**
   * Products on the shopping list the household already has this week (a bag of rice,
   * onions). They cost nothing, so their price goes back into the budget and they are
   * left out of the Kroger cart. Cleared when the household or store changes.
   */
  onHand?: string[];
}

export const EMPTY_PROFILE: Profile = {
  budgetCents: 12000,
  members: [{ name: 'Me', dailyCalories: 2000, restrictions: [] }],
  zip: '',
  store: null,
  ownedStaples: ['salt', 'black-pepper', 'olive-oil'],
};

type Action =
  | {
      type: 'loaded';
      profile: Profile | null;
      plan: PlanResponse | null;
      onboarded: boolean;
      onboarding: Onboarding | null;
      pendingSelection?: Selection | null;
      onHand?: string[];
    }
  | { type: 'saveProfile'; profile: Profile }
  | { type: 'setOnHand'; onHand: string[] }
  | { type: 'setPlan'; plan: PlanResponse | null }
  | { type: 'startOnboarding'; step: number }
  | { type: 'updateOnboarding'; patch: Partial<Onboarding> }
  | { type: 'finishOnboarding'; profile: Profile }
  | { type: 'skipOnboarding' }
  | { type: 'restoreFailed'; error: string };

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded':
      return {
        loaded: true,
        profile: action.profile ?? state.profile,
        plan: action.plan,
        onboarded: action.onboarded,
        onboarding: action.onboarding,
        pendingSelection: action.pendingSelection ?? null,
        restoreError: null,
        onHand: action.onHand ?? [],
      };
    case 'setOnHand':
      return { ...state, onHand: action.onHand };
    case 'saveProfile':
      // A changed household or store makes the old plan meaningless.
      return {
        ...state,
        profile: action.profile,
        plan: null,
        pendingSelection: null,
        restoreError: null,
        onHand: [],
      };
    case 'setPlan':
      return { ...state, plan: action.plan, pendingSelection: null, restoreError: null };
    case 'restoreFailed':
      return { ...state, restoreError: action.error };
    case 'startOnboarding':
      // Start from the current answers, so rerunning setup edits rather than resets.
      return { ...state, onboarding: { step: action.step, draft: state.profile } };
    case 'updateOnboarding': {
      const current = state.onboarding ?? { step: 0, draft: state.profile };
      return { ...state, onboarding: { ...current, ...action.patch } };
    }
    case 'finishOnboarding':
      return {
        ...state,
        profile: action.profile,
        plan: null,
        pendingSelection: null,
        restoreError: null,
        onHand: [],
        onboarded: true,
        onboarding: null,
      };
    case 'skipOnboarding':
      return { ...state, onboarded: true, onboarding: null };
  }
}

/**
 * What is written to the phone. A week with Discover recipes is kept as its selection
 * (recipe ids) only; any other week is kept whole so it opens instantly and offline.
 */
export function toSaved(state: State): {
  profile: Profile;
  plan: PlanResponse | null;
  selection?: Selection;
  onboarded: boolean;
  onboarding: Onboarding | null;
  onHand: string[];
} {
  const { profile, plan, onboarded, onboarding } = state;
  const setup = { onboarded, onboarding, onHand: state.onHand ?? [] };
  if (plan && hasDiscoverRecipes(plan.selection)) {
    return { profile, plan: null, selection: plan.selection, ...setup };
  }
  if (!plan && state.pendingSelection) {
    return { profile, plan: null, selection: state.pendingSelection, ...setup };
  }
  return { profile, plan, ...setup };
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
  startOnboarding(step?: number): void;
  updateOnboarding(patch: Partial<Onboarding>): void;
  finishOnboarding(profile: Profile): void;
  skipOnboarding(): void;
  /** Price a saved week with Discover recipes again. */
  restorePlan(): Promise<void>;
  /**
   * Mark a shopping-list product as already at home, or not, and price the week again
   * so the budget gets that money back. Rejects (and undoes the mark) if pricing fails.
   */
  toggleOnHand(productId: string): Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function isProfileComplete(p: Profile): boolean {
  return p.store !== null && p.members.length > 0 && p.budgetCents > 0;
}

/** The plan request for a profile; it must have a store. */
export function requestFor(profile: Profile, onHand: readonly string[] = []): PlanRequest {
  if (!profile.store) throw new Error('Choose a store first');
  return {
    locationId: profile.store.locationId,
    budgetCents: profile.budgetCents,
    members: profile.members,
    ownedStaples: profile.ownedStaples,
    onHand: [...onHand],
  };
}

/** `list` with `id` added, or removed if it was already there. */
export function toggled(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/**
 * Whether first-launch setup is done, for data saved before setup existed: anyone who
 * already finished their household counts as onboarded.
 */
export function savedOnboarded(saved: { onboarded?: unknown; profile?: Profile }): boolean {
  if (typeof saved.onboarded === 'boolean') return saved.onboarded;
  return !!saved.profile && isProfileComplete(saved.profile);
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
    onboarded: initialState?.onboarded ?? false,
    onboarding: initialState?.onboarding ?? null,
    pendingSelection: initialState?.pendingSelection ?? null,
    restoreError: initialState?.restoreError ?? null,
    onHand: initialState?.onHand ?? [],
  });

  useEffect(() => {
    if (state.loaded) return;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Partial<State> & { selection?: Selection }) : {};
        const onHand = Array.isArray(saved.onHand)
          ? saved.onHand.filter((id): id is string => typeof id === 'string')
          : [];
        dispatch({
          type: 'loaded',
          profile: saved.profile ?? null,
          plan: isCurrentPlan(saved.plan) ? saved.plan : null,
          onboarded: savedOnboarded(saved),
          onboarding: saved.onboarding ?? null,
          pendingSelection: Array.isArray(saved.selection?.snack) ? saved.selection : null,
          onHand,
        });
      })
      .catch(() =>
        dispatch({ type: 'loaded', profile: null, plan: null, onboarded: false, onboarding: null }),
      );
  }, [state.loaded]);

  useEffect(() => {
    if (!state.loaded) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(toSaved(state))).catch(() => {});
  }, [state]);

  const planRequest = useCallback(
    (): PlanRequest => requestFor(state.profile, state.onHand),
    [state],
  );

  // Taps can come faster than the server answers: track the latest marks, and only
  // apply the answer to the most recent request.
  const onHandRef = useRef(state.onHand ?? []);
  onHandRef.current = state.onHand ?? [];
  const onHandRequest = useRef(0);
  const toggleOnHand = useCallback(
    async (productId: string) => {
      const previous = onHandRef.current;
      const next = toggled(previous, productId);
      onHandRef.current = next;
      dispatch({ type: 'setOnHand', onHand: next });
      const plan = state.plan;
      if (!plan) return;
      const requestId = ++onHandRequest.current;
      try {
        const res = await api.evaluatePlan(requestFor(state.profile, next), plan.selection);
        if (requestId === onHandRequest.current) dispatch({ type: 'setPlan', plan: res });
      } catch (err) {
        if (requestId === onHandRequest.current) {
          onHandRef.current = previous;
          dispatch({ type: 'setOnHand', onHand: previous });
        }
        throw err;
      }
    },
    [api, state.plan, state.profile],
  );

  const restorePlan = useCallback(async () => {
    const selection = state.pendingSelection;
    if (!selection) return;
    try {
      dispatch({ type: 'setPlan', plan: await api.evaluatePlan(planRequest(), selection) });
    } catch (err) {
      dispatch({ type: 'restoreFailed', error: (err as Error).message });
    }
  }, [api, planRequest, state.pendingSelection]);

  // Price a saved week with Discover recipes once, right after loading.
  const triedRestore = useRef(false);
  useEffect(() => {
    if (!state.loaded || !state.pendingSelection || triedRestore.current) return;
    if (!isProfileComplete(state.profile)) return;
    triedRestore.current = true;
    void restorePlan();
  }, [state.loaded, state.pendingSelection, state.profile, restorePlan]);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      api,
      saveProfile: (profile) => dispatch({ type: 'saveProfile', profile }),
      setPlan: (plan) => dispatch({ type: 'setPlan', plan }),
      planRequest,
      startOnboarding: (step = 0) => dispatch({ type: 'startOnboarding', step }),
      updateOnboarding: (patch) => dispatch({ type: 'updateOnboarding', patch }),
      finishOnboarding: (profile) => dispatch({ type: 'finishOnboarding', profile }),
      skipOnboarding: () => dispatch({ type: 'skipOnboarding' }),
      restorePlan,
      toggleOnHand,
    }),
    [state, api, planRequest, restorePlan, toggleOnHand],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppStateProvider');
  return ctx;
}
