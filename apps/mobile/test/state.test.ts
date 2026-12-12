import {
  EMPTY_PROFILE,
  isCurrentPlan,
  isProfileComplete,
  reducer,
  requestFor,
  savedOnboarded,
  toggled,
  toSaved,
  type State,
} from '../src/state/AppState';
import { planResponse, store } from './fixtures';

const base: State = {
  loaded: true,
  profile: { ...EMPTY_PROFILE, store },
  plan: planResponse(),
  onboarded: true,
  onboarding: null,
};

describe('reducer', () => {
  it('clears the plan when the household changes', () => {
    const next = reducer(base, {
      type: 'saveProfile',
      profile: { ...base.profile, budgetCents: 9000 },
    });
    expect(next.profile.budgetCents).toBe(9000);
    expect(next.plan).toBeNull();
  });

  it('keeps defaults when nothing was saved', () => {
    const next = reducer(
      { ...base, loaded: false },
      {
        type: 'loaded',
        profile: null,
        plan: null,
        onboarded: false,
        onboarding: null,
      },
    );
    expect(next.loaded).toBe(true);
    expect(next.profile).toBe(base.profile);
  });

  it('stores a new plan', () => {
    const plan = planResponse({ costCents: 1 });
    expect(reducer(base, { type: 'setPlan', plan }).plan).toBe(plan);
  });
});

describe('items on hand', () => {
  it('toggles an item in and out of the list', () => {
    expect(toggled([], 'rice')).toEqual(['rice']);
    expect(toggled(['rice', 'onion'], 'rice')).toEqual(['onion']);
  });

  it('sends them with every plan request', () => {
    expect(requestFor(base.profile, ['rice']).onHand).toEqual(['rice']);
    expect(requestFor(base.profile).onHand).toEqual([]);
  });

  it('keeps them across swaps, and saves them on the phone', () => {
    const marked = reducer(base, { type: 'setOnHand', onHand: ['rice'] });
    const swapped = reducer(marked, { type: 'setPlan', plan: planResponse({ costCents: 1 }) });
    expect(swapped.onHand).toEqual(['rice']);
    expect(toSaved(swapped).onHand).toEqual(['rice']);
  });

  it('clears them when the household or store changes', () => {
    const marked = reducer(base, { type: 'setOnHand', onHand: ['rice'] });
    expect(reducer(marked, { type: 'saveProfile', profile: base.profile }).onHand).toEqual([]);
    expect(reducer(marked, { type: 'finishOnboarding', profile: base.profile }).onHand).toEqual([]);
  });

  it('loads saved items, and none from data saved before they existed', () => {
    const load = (onHand?: string[]) =>
      reducer(
        { ...base, loaded: false },
        { type: 'loaded', profile: null, plan: null, onboarded: true, onboarding: null, onHand },
      ).onHand;
    expect(load(['rice'])).toEqual(['rice']);
    expect(load()).toEqual([]);
  });
});

describe('onboarding', () => {
  it('starts from the current answers, so rerunning setup edits them', () => {
    const next = reducer(base, { type: 'startOnboarding', step: 1 });
    expect(next.onboarding).toEqual({ step: 1, draft: base.profile });
    // The existing plan and profile stay until setup is finished.
    expect(next.plan).toBe(base.plan);
  });

  it('saves the step and answers as you go', () => {
    const started = reducer(
      { ...base, onboarded: false },
      { type: 'updateOnboarding', patch: { step: 2 } },
    );
    expect(started.onboarding).toEqual({ step: 2, draft: base.profile });
    const draft = { ...base.profile, budgetCents: 8000 };
    const next = reducer(started, { type: 'updateOnboarding', patch: { draft } });
    expect(next.onboarding).toEqual({ step: 2, draft });
  });

  it('finishing saves the profile, clears the old plan and the draft', () => {
    const profile = { ...base.profile, budgetCents: 15000 };
    const next = reducer(
      { ...base, onboarded: false, onboarding: { step: 5, draft: profile } },
      { type: 'finishOnboarding', profile },
    );
    expect(next).toMatchObject({ profile, plan: null, onboarded: true, onboarding: null });
  });

  it('skipping keeps the profile and stops asking', () => {
    const next = reducer(
      { ...base, onboarded: false, onboarding: { step: 3, draft: base.profile } },
      { type: 'skipOnboarding' },
    );
    expect(next).toMatchObject({ profile: base.profile, onboarded: true, onboarding: null });
  });

  it('treats a household finished before setup existed as onboarded', () => {
    expect(savedOnboarded({ profile: { ...EMPTY_PROFILE, store } })).toBe(true);
    expect(savedOnboarded({ profile: EMPTY_PROFILE })).toBe(false);
    expect(savedOnboarded({})).toBe(false);
    expect(savedOnboarded({ onboarded: false, profile: { ...EMPTY_PROFILE, store } })).toBe(false);
  });
});

describe('isProfileComplete', () => {
  it('requires a store', () => {
    expect(isProfileComplete(EMPTY_PROFILE)).toBe(false);
    expect(isProfileComplete({ ...EMPTY_PROFILE, store })).toBe(true);
  });
});

describe('isCurrentPlan', () => {
  it('accepts a plan from this version of the app', () => {
    expect(isCurrentPlan(planResponse())).toBe(true);
  });

  it('rejects a plan saved before per-serving calories existed', () => {
    const old = planResponse();
    old.plan.meals = old.plan.meals.map(
      ({ caloriesPerServing: _c, servingSize: _s, ...m }) => m,
    ) as never;
    expect(isCurrentPlan(old)).toBe(false);
    expect(isCurrentPlan(null)).toBe(false);
    const beforeSnacks = planResponse();
    delete (beforeSnacks.selection as Partial<typeof beforeSnacks.selection>).snack;
    expect(isCurrentPlan(beforeSnacks)).toBe(false);
    expect(isCurrentPlan({})).toBe(false);
  });
});
