import { dailyTargets } from '@meal-planner/core';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { MacroProgress, shareOf } from '../src/components/MacroProgress';
import { colors } from '../src/theme';
import { SetupScreen, validate } from '../src/screens/SetupScreen';
import { WeekScreen } from '../src/screens/WeekScreen';
import { EMPTY_PROFILE, useApp, type Profile, type State } from '../src/state/AppState';
import {
  describeTargets,
  draftFromGoal,
  EMPTY_OVERRIDES,
  goalErrors,
  goalFromDraft,
  mismatchNote,
  previewTargets,
  type GoalDraft,
} from '../src/state/goals';
import { planResponse, renderWithState, store } from './fixtures';
import { render } from '@testing-library/react-native';

/** Renders the setup form next to a probe that records the saved profile. */
let saved: Profile | null = null;
function Probe() {
  saved = useApp().state.profile;
  return null;
}
const setupWithProbe = (state?: Partial<State>) =>
  renderWithState(
    <>
      <SetupScreen />
      <Probe />
    </>,
    state ? { state } : undefined,
  );

const cut: GoalDraft = { goal: 'cutting', weight: '', overrides: { ...EMPTY_OVERRIDES } };

describe('goal drafts', () => {
  it('round-trips a saved goal through the form', () => {
    const goal = { goal: 'bulking' as const, bodyWeightLb: 180, overrides: { proteinG: 150 } };
    expect(goalFromDraft(draftFromGoal(goal))).toEqual(goal);
  });

  it('saves "calories only" as no goal at all', () => {
    expect(goalFromDraft(draftFromGoal(undefined))).toBeUndefined();
  });

  it('leaves out blank weight and overrides', () => {
    expect(goalFromDraft(cut)).toEqual({ goal: 'cutting' });
  });

  it.each([
    [{ ...cut, weight: '20' }, /body weight must be 50 to 700 lb/],
    [{ ...cut, weight: 'abc' }, /body weight/],
    [{ ...cut, overrides: { ...EMPTY_OVERRIDES, calories: '100' } }, /calories must be/],
    [{ ...cut, overrides: { ...EMPTY_OVERRIDES, proteinG: '12.5' } }, /protein must be a whole/],
    [{ ...cut, overrides: { ...EMPTY_OVERRIDES, fatG: '5000' } }, /fat must be/],
  ])('rejects %j', (draft, message) => {
    expect(goalErrors(draft, 'Sam').join(' ')).toMatch(message);
  });

  it('ignores goal fields for calories only', () => {
    expect(goalErrors({ ...cut, goal: null, weight: '1' }, 'Sam')).toEqual([]);
  });

  it('previews the targets the planner will use', () => {
    expect(previewTargets('2000', cut)).toEqual({
      calories: 1600,
      proteinG: 140,
      carbsG: 140,
      fatG: 53,
    });
    expect(previewTargets('2000', { ...cut, weight: '180' })!.proteinG).toBe(180);
    expect(previewTargets('2000', { ...cut, goal: null })).toBeNull();
    expect(previewTargets('20', cut)).toBeNull();
  });

  it('keeps previewing the suggestion while a field is half typed', () => {
    const typing = { ...cut, overrides: { ...EMPTY_OVERRIDES, proteinG: '12a' } };
    expect(previewTargets('2000', typing)!.proteinG).toBe(140);
  });

  it('keeps valid numbers in the preview while another field is half typed', () => {
    const typing = { ...cut, overrides: { ...EMPTY_OVERRIDES, proteinG: '180', carbsG: 'ab' } };
    expect(previewTargets('2000', typing)!.proteinG).toBe(180);
  });

  it('previews from a calorie target set by hand even without maintenance calories', () => {
    const typed = { ...cut, overrides: { ...EMPTY_OVERRIDES, calories: '1800' } };
    expect(previewTargets('', typed)!.calories).toBe(1800);
    expect(previewTargets('2000.5', cut)).toBeNull();
  });

  it('accepts only plain numbers', () => {
    expect(goalErrors({ ...cut, weight: '1e2' }, 'Sam')).toHaveLength(1);
    expect(
      goalErrors({ ...cut, overrides: { ...EMPTY_OVERRIDES, fatG: '0x10' } }, 'Sam'),
    ).toHaveLength(1);
    expect(goalErrors({ ...cut, weight: '172.5' }, 'Sam')).toEqual([]);
  });

  it('notes when typed macros do not add up to the calories', () => {
    expect(mismatchNote({ calories: 2000, proteinG: 300, carbsG: 300, fatG: 100 })).toBe(
      'These add up to 3,300 calories, not 2,000.',
    );
    expect(mismatchNote(dailyTargets(2000, { goal: 'cutting' }))).toBeNull();
  });

  it('describes targets in one line', () => {
    expect(describeTargets({ calories: 1600, proteinG: 140, carbsG: 140, fatG: 53 })).toBe(
      '1,600 cal · 140 g protein · 140 g carbs · 53 g fat',
    );
  });

  it('adds goal problems to the form validation', () => {
    const member = {
      name: 'Sam',
      calories: '2000',
      restrictions: [],
      goal: { ...cut, weight: '9' },
    };
    expect(validate('120', [member], store).join(' ')).toMatch(/Sam's body weight/);
  });
});

describe('SetupScreen goals', () => {
  it('starts on calories only and shows targets once a goal is picked', async () => {
    await renderWithState(<SetupScreen />);
    expect(
      screen.getByRole('radio', { name: 'Calories only' }).props.accessibilityState.checked,
    ).toBe(true);
    expect(screen.queryByTestId('goal-targets')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Cut' }));
    expect(screen.getByTestId('goal-targets').props.children).toBe(
      '1,600 cal · 140 g protein · 140 g carbs · 53 g fat',
    );
    expect(screen.getByText(/not medical advice/)).toBeTruthy();
    expect(screen.getByText('maintenance cal/day')).toBeTruthy();
  });

  it('updates the targets as body weight is typed', async () => {
    await renderWithState(<SetupScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Cut' }));
    await fireEvent.changeText(
      screen.getByLabelText("Me's body weight in pounds (optional)"),
      '200',
    );
    expect(screen.getByTestId('goal-targets').props.children).toMatch(/^1,600 cal · 200 g protein/);
  });

  it('saves the goal, weight and numbers set by hand with the household', async () => {
    await setupWithProbe();
    await fireEvent.press(screen.getByRole('radio', { name: 'Bulk' }));
    await fireEvent.changeText(
      screen.getByLabelText("Me's body weight in pounds (optional)"),
      '170',
    );
    await fireEvent.press(screen.getByRole('button', { name: "Edit Me's numbers" }));
    await fireEvent.changeText(screen.getByLabelText("Me's daily protein target"), '160');
    await fireEvent.press(screen.getByRole('button', { name: 'Save and plan my week' }));
    await waitFor(() => expect(saved!.members[0]!.goal).toBeDefined());
    expect(saved!.members[0]).toEqual({
      name: 'Me',
      dailyCalories: 2000,
      restrictions: [],
      goal: { goal: 'bulking', bodyWeightLb: 170, overrides: { proteinG: 160 } },
    });
  });

  it('clears numbers set by hand when going back to the suggestion', async () => {
    const profile = {
      ...EMPTY_PROFILE,
      store,
      members: [
        {
          name: 'Me',
          dailyCalories: 2000,
          restrictions: [],
          goal: { goal: 'cutting' as const, overrides: { proteinG: 100 } },
        },
      ],
    };
    await renderWithState(<SetupScreen />, { state: { profile } });
    expect(screen.getByLabelText("Me's daily protein target").props.value).toBe('100');
    await fireEvent.press(screen.getByRole('button', { name: 'Use suggested targets for Me' }));
    expect(screen.queryByLabelText("Me's daily protein target")).toBeNull();
    expect(screen.getByTestId('goal-targets').props.children).toMatch(/140 g protein/);
  });

  it('blocks saving with a bad body weight and says why', async () => {
    await renderWithState(<SetupScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Cut' }));
    await fireEvent.changeText(
      screen.getByLabelText("Me's body weight in pounds (optional)"),
      '20',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Save and plan my week' }));
    expect(screen.getAllByText(/Me's body weight must be 50 to 700 lb/).length).toBeGreaterThan(0);
  });

  it("keeps a person's numbers with them when someone above is removed", async () => {
    const profile = {
      ...EMPTY_PROFILE,
      store,
      members: [
        { name: 'Ana', dailyCalories: 2000, restrictions: [] },
        {
          name: 'Ben',
          dailyCalories: 2400,
          restrictions: [],
          goal: { goal: 'bulking' as const, overrides: { proteinG: 190 } },
        },
      ],
    };
    await renderWithState(<SetupScreen />, { state: { profile } });
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Ana' }));
    expect(screen.getByLabelText("Ben's daily protein target").props.value).toBe('190');
    expect(screen.getByRole('radio', { name: 'Bulk' }).props.accessibilityState.checked).toBe(true);
  });

  it('warns under the preview when typed numbers do not add up', async () => {
    await renderWithState(<SetupScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Maintain' }));
    await fireEvent.press(screen.getByRole('button', { name: "Edit Me's numbers" }));
    await fireEvent.changeText(screen.getByLabelText("Me's daily protein target"), '400');
    await fireEvent.changeText(screen.getByLabelText("Me's daily carbs target"), '300');
    expect(screen.getByText(/These add up to .* calories, not 2,000\./)).toBeTruthy();
  });

  it('names the calories field as maintenance once a goal is picked', async () => {
    await renderWithState(<SetupScreen />);
    expect(screen.getByLabelText('Person 1 daily calories')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Cut' }));
    expect(screen.getByLabelText('Person 1 maintenance calories')).toBeTruthy();
  });

  it('saves calories only without a goal field', async () => {
    const profile = {
      ...EMPTY_PROFILE,
      store,
      members: [
        { name: 'Me', dailyCalories: 2000, restrictions: [], goal: { goal: 'cutting' as const } },
      ],
    };
    await setupWithProbe({ profile });
    await fireEvent.press(screen.getByRole('radio', { name: 'Calories only' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save and plan my week' }));
    await waitFor(() => expect(saved!.members[0]).not.toHaveProperty('goal'));
    expect(saved!.members[0]).toEqual({ name: 'Me', dailyCalories: 2000, restrictions: [] });
  });
});

/** A planned member built from a real goal, as the API would return it. */
function plannedMember(share: { proteinG: number; carbsG: number; fatG: number }) {
  const daily = dailyTargets(2000, { goal: 'cutting' }); // 1600 / 140 / 140 / 53
  const week = 7 * 0.9;
  return {
    name: 'Sam',
    snacksPerDay: 1,
    plannedCalories: 10000,
    targetCalories: daily.calories * week,
    goal: 'cutting' as const,
    dailyTargets: daily,
    targetMacros: {
      proteinG: daily.proteinG * week,
      carbsG: daily.carbsG * week,
      fatG: daily.fatG * week,
    },
    plannedMacros: {
      proteinG: daily.proteinG * 7 * share.proteinG,
      carbsG: daily.carbsG * 7 * share.carbsG,
      fatG: daily.fatG * 7 * share.fatG,
    },
  };
}

describe('MacroProgress', () => {
  it('rounds the share of a target', () => {
    expect(shareOf(90, 140)).toBe(64);
    expect(shareOf(5, 0)).toBe(0);
  });

  it('shows grams a day against the same daily targets as the household screen', async () => {
    await render(
      <MacroProgress member={plannedMember({ proteinG: 0.64, carbsG: 0.9, fatG: 1.2 })} />,
    );
    expect(screen.getByText('90 of 140 g')).toBeTruthy();
    expect(screen.getByText('126 of 140 g')).toBeTruthy();
    expect(screen.getByText('64 of 53 g')).toBeTruthy();
    expect(screen.getByLabelText("Sam's protein: 90 of 140 g a day")).toBeTruthy();
  });

  const fillColor = (key: string) =>
    StyleSheet.flatten(screen.getByTestId(`macro-fill-${key}`).props.style).backgroundColor;

  it('reads a week planned right on its 90% aim as on target, not short', async () => {
    await render(
      <MacroProgress member={plannedMember({ proteinG: 0.9, carbsG: 0.9, fatG: 0.9 })} />,
    );
    expect(
      screen.getByLabelText("Sam's protein: 126 of 140 g a day").props.accessibilityValue.now,
    ).toBe(90);
    for (const key of ['proteinG', 'carbsG', 'fatG']) expect(fillColor(key)).toBe(colors.primary);
  });

  it('turns a bar amber when it is well off the aim', async () => {
    await render(
      <MacroProgress member={plannedMember({ proteinG: 0.5, carbsG: 0.9, fatG: 0.9 })} />,
    );
    expect(fillColor('proteinG')).toBe(colors.warning);
    expect(fillColor('carbsG')).toBe(colors.primary);
  });

  it('shows nothing without a goal or for an older saved plan', async () => {
    const m = plannedMember({ proteinG: 1, carbsG: 1, fatG: 1 });
    await render(<MacroProgress member={{ ...m, targetMacros: null, dailyTargets: null }} />);
    expect(screen.queryByText(/ g$/)).toBeNull();
    await render(<MacroProgress member={{ ...m, plannedMacros: undefined }} />);
    expect(screen.queryByText(/ g$/)).toBeNull();
  });
});

describe('WeekScreen macros', () => {
  it("shows each person's goal and macro progress, with a note on the 90% aim", async () => {
    const plan = planResponse({
      members: [plannedMember({ proteinG: 0.64, carbsG: 0.9, fatG: 1 })],
    });
    await renderWithState(<WeekScreen />, { state: { plan } as Partial<State> });
    expect(screen.getByText(/Sam \(cut\)/)).toBeTruthy();
    expect(screen.getByText('90 of 140 g')).toBeTruthy();
    expect(screen.getByText(/Plans cover about 90% of the day/)).toBeTruthy();
  });

  it('shows no macros for a household without goals', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(screen.queryByText(/Plans cover about 90%/)).toBeNull();
  });

  it('does not crash on a saved plan with a goal this version does not know', async () => {
    const m = { ...plannedMember({ proteinG: 1, carbsG: 1, fatG: 1 }), goal: 'recomp' };
    const plan = planResponse({ members: [m as never] });
    await renderWithState(<WeekScreen />, { state: { plan } as Partial<State> });
    expect(screen.getByText(/^Sam: /)).toBeTruthy();
  });
});
