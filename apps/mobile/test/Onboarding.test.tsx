import { Text } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Index from '../src/app/index';
import { OnboardingScreen } from '../src/screens/OnboardingScreen';
import { SetupScreen } from '../src/screens/SetupScreen';
import { AppStateProvider, EMPTY_PROFILE, useApp, type State } from '../src/state/AppState';
import { fakeApi, planResponse, renderWithState, store } from './fixtures';
import { router } from './setup';

jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 0, bottom: 0, left: 0, right: 0 };
  return {
    useSafeAreaInsets: () => insets,
    SafeAreaProvider: ({ children }: { children: unknown }) => children,
  };
});
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

/** Renders the screen with a probe that exposes the latest app state. */
async function renderOnboarding(state: Partial<State> = {}, api = fakeApi()) {
  const latest: { state?: State } = {};
  function Probe() {
    latest.state = useApp().state;
    return null;
  }
  await renderWithState(
    <>
      <OnboardingScreen />
      <Probe />
    </>,
    { api, state: { profile: EMPTY_PROFILE, onboarded: false, ...state } },
  );
  return { api, latest };
}

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

describe('OnboardingScreen', () => {
  it('walks through every step and plans the first week', async () => {
    const { api, latest } = await renderOnboarding();
    expect(screen.getByText('A week of meals that fits your budget')).toBeTruthy();
    await press('Get started');

    // People
    expect(screen.getByText("Who's eating?")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Person 1 name'), 'Alex');
    await press('Add person');
    expect(screen.getByRole('button', { name: 'Continue', disabled: true })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Person 2 name'), 'Sam');
    await press('Fewer calories for Sam');
    expect(screen.getByLabelText('1900 calories a day')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('checkbox', { name: 'Vegetarian' })[1]!);
    await press('Continue');

    // Budget
    expect(screen.getByText('What can you spend each week?')).toBeTruthy();
    await press('$100 a week');
    expect(screen.getByLabelText('Weekly budget in dollars').props.value).toBe('100');
    await press('Continue');

    // Store
    expect(screen.getByText('Pick your Kroger store')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continue', disabled: true })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('ZIP code'), '45202');
    await press('Find stores');
    expect(api.findStores).toHaveBeenCalledWith('45202');
    await fireEvent.press(await screen.findByRole('radio', { name: /Kroger Marketplace/ }));
    await press('Continue');

    // Pantry
    expect(screen.getByText("Skip what's in your pantry")).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Cumin' }));
    expect(screen.getByText('Connect your Kroger account')).toBeTruthy();
    await press('Continue');

    // Summary
    expect(screen.getByText("You're all set")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'People: Alex, Sam. Change' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Budget: $100.00 a week. Change' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Store: Kroger Marketplace. Change' })).toBeTruthy();
    await press('Plan my first week');

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/week'));
    expect(api.createPlan).toHaveBeenCalledWith({
      locationId: store.locationId,
      budgetCents: 10000,
      members: [
        { name: 'Alex', dailyCalories: 2000, restrictions: [] },
        { name: 'Sam', dailyCalories: 1900, restrictions: ['vegetarian'] },
      ],
      ownedStaples: [...EMPTY_PROFILE.ownedStaples, 'cumin'],
      onHand: [],
    });
    expect(latest.state).toMatchObject({ onboarded: true, onboarding: null });
    expect(latest.state?.profile.budgetCents).toBe(10000);
    expect(latest.state?.plan).toEqual(planResponse());
  });

  it('resumes on the saved step with the saved answers', async () => {
    await renderOnboarding({
      onboarding: { step: 2, draft: { ...EMPTY_PROFILE, budgetCents: 9500 } },
    });
    expect(screen.getByText('What can you spend each week?')).toBeTruthy();
    expect(screen.getByText('Step 2 of 5')).toBeTruthy();
    expect(screen.getByLabelText('Weekly budget in dollars').props.value).toBe('95');
  });

  it('skips to the summary, which says what is missing', async () => {
    const { api, latest } = await renderOnboarding({
      onboarding: { step: 1, draft: EMPTY_PROFILE },
    });
    await press('Skip to the summary');
    expect(screen.getByRole('button', { name: 'Store: Choose your store. Change' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Plan my first week', disabled: true })).toBeTruthy();

    await press('Store: Choose your store. Change');
    expect(screen.getByText('Pick your Kroger store')).toBeTruthy();
    await press('Skip to the summary');
    await press('Finish without planning');
    expect(api.createPlan).not.toHaveBeenCalled();
    expect(latest.state).toMatchObject({ onboarded: true, onboarding: null, plan: null });
    expect(router.replace).toHaveBeenCalledWith('/week');
  });

  it('stays on the summary and explains when planning fails', async () => {
    const api = fakeApi({ createPlan: jest.fn().mockRejectedValue(new Error('Kroger is down')) });
    const { latest } = await renderOnboarding(
      { onboarding: { step: 5, draft: { ...EMPTY_PROFILE, store } } },
      api,
    );
    await press('Plan my first week');
    expect(await screen.findByText('Kroger is down')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    expect(latest.state?.onboarded).toBe(false);
    expect(screen.getByRole('button', { name: 'Finish without planning' })).toBeTruthy();
  });

  it('can be put off from the welcome screen', async () => {
    const { latest } = await renderOnboarding();
    await press('Set up later');
    expect(latest.state).toMatchObject({ onboarded: true, onboarding: null });
    expect(router.replace).toHaveBeenCalledWith('/week');
  });

  it('goes back a step', async () => {
    await renderOnboarding({ onboarding: { step: 3, draft: EMPTY_PROFILE } });
    await press('Back');
    expect(screen.getByText('What can you spend each week?')).toBeTruthy();
  });
});

describe('first launch', () => {
  async function redirectFor(state: Partial<State>) {
    await render(
      <AppStateProvider api={fakeApi()} initialState={{ loaded: true, ...state }}>
        <Text>
          <Index />
        </Text>
      </AppStateProvider>,
    );
  }

  it('opens setup until it is finished or skipped', async () => {
    await redirectFor({ onboarded: false });
    expect(screen.getByText('redirect:/onboarding')).toBeTruthy();
  });

  it('opens the week once set up', async () => {
    await redirectFor({ onboarded: true, profile: { ...EMPTY_PROFILE, store } });
    expect(screen.getByText('redirect:/week')).toBeTruthy();
  });
});

describe('Household', () => {
  it('can run setup again, starting from the current answers', async () => {
    const latest: { state?: State } = {};
    function Probe() {
      latest.state = useApp().state;
      return null;
    }
    await renderWithState(
      <>
        <SetupScreen />
        <Probe />
      </>,
      { state: { onboarded: true } },
    );
    await press('Run setup again');
    expect(router.push).toHaveBeenCalledWith('/onboarding');
    expect(latest.state?.onboarding).toEqual({ step: 1, draft: latest.state?.profile });
  });
});
