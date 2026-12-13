import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { SetupScreen, validate } from '../src/screens/SetupScreen';
import { EMPTY_PROFILE } from '../src/state/AppState';
import { fakeApi, renderWithState, store } from './fixtures';
import { router } from './setup';

describe('validate', () => {
  const member = { name: 'Sam', calories: '2000', restrictions: [] };
  it('accepts a complete household', () => {
    expect(validate('120', [member], store)).toEqual([]);
  });
  it.each([
    ['', [member], store, /budget/],
    ['120', [], store, /at least one person/],
    ['120', [{ ...member, name: ' ' }], store, /needs a name/],
    ['120', [{ ...member, calories: '200' }], store, /500 to 6,000/],
    ['120', [member], null, /store/],
    ['120', [member, { ...member, name: 'sam ' }], store, /Two people are named sam/],
  ] as const)('rejects budget %p', (budget, members, s, message) => {
    expect(validate(budget, [...members], s).join(' ')).toMatch(message);
  });
});

describe('SetupScreen', () => {
  it('shows what is missing instead of saving', async () => {
    await renderWithState(<SetupScreen />, { state: { profile: EMPTY_PROFILE } });
    await fireEvent.press(screen.getByRole('button', { name: 'Save and plan my week' }));
    // Under the store field, and again in the summary above Save.
    expect(screen.getAllByText(/Choose your Kroger store/)).toHaveLength(2);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("shows a person's problems under that person, and counts them above Save", async () => {
    await renderWithState(<SetupScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add person' }));
    await fireEvent.changeText(screen.getByLabelText('Person 2 daily calories'), '90');
    await fireEvent.press(screen.getByRole('button', { name: 'Save and plan my week' }));
    expect(screen.getAllByText('Person 2 needs a name.')).toHaveLength(1);
    expect(screen.getByText(/^2 things to fix: Person 2 needs a name\./)).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('keeps field errors hidden until you try to save', async () => {
    await renderWithState(<SetupScreen />, { state: { profile: EMPTY_PROFILE } });
    expect(screen.queryByText(/Choose your Kroger store/)).toBeNull();
  });

  it('finds stores by ZIP and lets you pick one', async () => {
    const api = fakeApi();
    await renderWithState(<SetupScreen />, { api, state: { profile: EMPTY_PROFILE } });
    await fireEvent.changeText(screen.getByLabelText('ZIP code'), '45202');
    await fireEvent.press(screen.getByRole('button', { name: 'Find stores' }));
    expect(api.findStores).toHaveBeenCalledWith('45202');
    const option = await screen.findByRole('radio', { name: /Kroger Marketplace/ });
    await fireEvent.press(option);
    expect(option.props.accessibilityState.checked).toBe(true);
  });

  it('rejects a malformed ZIP without calling the server', async () => {
    const api = fakeApi();
    await renderWithState(<SetupScreen />, { api, state: { profile: EMPTY_PROFILE } });
    await fireEvent.changeText(screen.getByLabelText('ZIP code'), '452');
    await fireEvent.press(screen.getByRole('button', { name: 'Find stores' }));
    expect(screen.getByText('Enter a 5-digit ZIP code.')).toBeTruthy();
    expect(api.findStores).not.toHaveBeenCalled();
  });

  it('adds a person with a diet and saves the household', async () => {
    await renderWithState(<SetupScreen />);
    await fireEvent.changeText(screen.getByLabelText('Weekly budget in dollars'), '95.50');
    await fireEvent.press(screen.getByRole('button', { name: 'Add person' }));
    await fireEvent.changeText(screen.getByLabelText('Person 2 name'), 'Kid');
    await fireEvent.changeText(screen.getByLabelText('Person 2 daily calories'), '1400');
    await fireEvent.press(screen.getAllByRole('checkbox', { name: 'Vegetarian' })[1]!);
    await fireEvent.press(screen.getByRole('button', { name: 'Save and plan my week' }));
    // Switches to the week tab; never stacks another week screen.
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith('/week'));
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('removes a person', async () => {
    await renderWithState(<SetupScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add person' }));
    await fireEvent.changeText(screen.getByLabelText('Person 2 name'), 'Kid');
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Kid' }));
    expect(screen.queryByLabelText('Person 2 name')).toBeNull();
  });
});
