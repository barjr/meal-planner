import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { MacroProgress, shareOf } from '../src/components/MacroProgress';
import { SetupScreen, validate } from '../src/screens/SetupScreen';
import { WeekScreen } from '../src/screens/WeekScreen';
import { EMPTY_PROFILE, useApp, type Profile, type State } from '../src/state/AppState';
import {
  describeTargets,
  draftFromGoal,
  EMPTY_OVERRIDES,
  goalErrors,
  goalFromDraft,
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

describe('MacroProgress', () => {
  const member = {
    name: 'Sam',
    snacksPerDay: 1,
    plannedCalories: 10000,
    targetCalories: 10080,
    goal: 'cutting' as const,
    plannedMacros: { proteinG: 630, carbsG: 1050, fatG: 350 },
    targetMacros: { proteinG: 882, carbsG: 882, fatG: 334 },
  };

  it('rounds the share of a target', () => {
    expect(shareOf(630, 882)).toBe(71);
    expect(shareOf(5, 0)).toBe(0);
  });

  it('shows grams a day and the share of each target', async () => {
    await render(<MacroProgress member={member} />);
    expect(screen.getByText('90 g/day · 71%')).toBeTruthy();
    expect(screen.getByText('150 g/day · 119%')).toBeTruthy();
    expect(screen.getByText('50 g/day · 105%')).toBeTruthy();
    expect(screen.getByLabelText("Sam's protein: 90 g a day, 71% of target")).toBeTruthy();
  });

  it('shows nothing without a goal or for an older saved plan', async () => {
    await render(<MacroProgress member={{ ...member, targetMacros: null }} />);
    expect(screen.queryByText(/g\/day/)).toBeNull();
    await render(<MacroProgress member={{ ...member, plannedMacros: undefined }} />);
    expect(screen.queryByText(/g\/day/)).toBeNull();
  });
});

describe('WeekScreen macros', () => {
  it("shows each person's goal and macro progress", async () => {
    const plan = planResponse({
      members: [
        {
          name: 'Sam',
          snacksPerDay: 2,
          plannedCalories: 12600,
          targetCalories: 12600,
          goal: 'cutting',
          plannedMacros: { proteinG: 630, carbsG: 1050, fatG: 350 },
          targetMacros: { proteinG: 882, carbsG: 882, fatG: 334 },
        },
      ],
    });
    await renderWithState(<WeekScreen />, { state: { plan } as Partial<State> });
    expect(screen.getByText(/Sam \(cut\)/)).toBeTruthy();
    expect(screen.getByText('90 g/day · 71%')).toBeTruthy();
  });

  it('shows no macros for a household without goals', async () => {
    await renderWithState(<WeekScreen />, { state: { plan: planResponse() } });
    expect(screen.queryByText(/g\/day/)).toBeNull();
  });
});
