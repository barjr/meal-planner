import { EMPTY_PROFILE, isProfileComplete, reducer, type State } from '../src/state/AppState';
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
