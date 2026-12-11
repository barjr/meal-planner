import {
  EMPTY_PROFILE,
  isCurrentPlan,
  isProfileComplete,
  reducer,
  type State,
} from '../src/state/AppState';
import { planResponse, store } from './fixtures';

const base: State = { loaded: true, profile: { ...EMPTY_PROFILE, store }, plan: planResponse() };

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
    const next = reducer({ ...base, loaded: false }, { type: 'loaded', profile: null, plan: null });
    expect(next.loaded).toBe(true);
    expect(next.profile).toBe(base.profile);
  });

  it('stores a new plan', () => {
    const plan = planResponse({ costCents: 1 });
    expect(reducer(base, { type: 'setPlan', plan }).plan).toBe(plan);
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
