import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { ApiError } from '../src/api/client';
import { ShoppingScreen } from '../src/screens/ShoppingScreen';
import { fakeApi, planResponse, renderWithState } from './fixtures';

jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(),
  maybeCompleteAuthSession: jest.fn(),
}));
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (k: string) => store.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void store.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void store.delete(k)),
  };
});
jest.mock('expo-linking', () => ({
  createURL: (path: string) => `exp://192.168.1.20:8081/--/${path}`,
  parse: (url: string) => ({
    queryParams: Object.fromEntries(new URL(url.replace(/^exp:/, 'http:')).searchParams),
  }),
  openURL: jest.fn(),
}));

const openAuth = WebBrowser.openAuthSessionAsync as jest.Mock;
const RETURN = 'exp://192.168.1.20:8081/--/kroger-connected';

beforeEach(async () => {
  await SecureStore.deleteItemAsync('meal-planner.kroger-session');
});

async function press() {
  await fireEvent.press(screen.getByRole('button', { name: /to Kroger cart/ }));
}

it('signs in with Kroger the first time, then adds the list for pickup', async () => {
  openAuth.mockResolvedValue({ type: 'success', url: `${RETURN}?code=one-time` });
  const api = fakeApi();
  await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
  // Salt is already in the pantry, so only the spinach (and anything else unowned) goes.
  expect(screen.getByRole('button', { name: 'Add 2 items to Kroger cart' })).toBeTruthy();
  await press();
  expect(openAuth).toHaveBeenCalledWith(`http://api/kroger/connect?returnTo=${RETURN}`, RETURN);
  expect(api.exchangeKrogerCode).toHaveBeenCalledWith('one-time');
  expect(api.addToCart).toHaveBeenCalledWith('session-1', [
    { productId: 'spinach', quantity: 2 },
    expect.objectContaining({ quantity: expect.any(Number) }),
  ]);
  expect(
    await screen.findByText('Added 2 items (3 packages) to your Kroger cart for pickup.'),
  ).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: /Open your Kroger cart/ }));
  expect(Linking.openURL).toHaveBeenCalledWith('https://www.kroger.com/cart');
});

it('reuses the saved sign-in and lists what it could not add', async () => {
  await SecureStore.setItemAsync('meal-planner.kroger-session', 'saved');
  const api = fakeApi({
    addToCart: jest.fn().mockResolvedValue({
      added: 1,
      packages: 2,
      skipped: [{ productId: 'cumin', name: 'Ground cumin', reason: 'not matched' }],
      modality: 'PICKUP',
      cartUrl: 'https://www.kroger.com/cart',
    }),
  });
  await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
  await press();
  expect(openAuth).not.toHaveBeenCalled();
  expect(api.addToCart).toHaveBeenCalledWith('saved', expect.any(Array));
  expect(await screen.findByText(/pick these up yourself: Ground cumin/)).toBeTruthy();
});

it('signs in again when the saved sign-in has expired', async () => {
  await SecureStore.setItemAsync('meal-planner.kroger-session', 'stale');
  openAuth.mockResolvedValue({ type: 'success', url: `${RETURN}?code=again` });
  const addToCart = jest
    .fn()
    .mockRejectedValueOnce(new ApiError('Your Kroger sign-in expired.', 401))
    .mockResolvedValue({ added: 2, packages: 3, skipped: [], modality: 'PICKUP', cartUrl: 'x' });
  const api = fakeApi({ addToCart });
  await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
  await press();
  await screen.findByText(/Added 2 items/);
  expect(addToCart.mock.calls.map((c) => c[0])).toEqual(['stale', 'session-1']);
});

it('does nothing when the shopper closes the sign-in', async () => {
  openAuth.mockResolvedValue({ type: 'cancel' });
  const api = fakeApi();
  await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
  await press();
  await waitFor(() => expect(openAuth).toHaveBeenCalled());
  expect(api.addToCart).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('shows server errors', async () => {
  await SecureStore.setItemAsync('meal-planner.kroger-session', 'saved');
  const api = fakeApi({
    addToCart: jest.fn().mockRejectedValue(new Error('Kroger is unavailable right now.')),
  });
  await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
  await press();
  expect(await screen.findByText('Kroger is unavailable right now.')).toBeTruthy();
});

it('signs out of Kroger', async () => {
  await SecureStore.setItemAsync('meal-planner.kroger-session', 'saved');
  const api = fakeApi();
  await renderWithState(<ShoppingScreen />, { api, state: { plan: planResponse() } });
  await fireEvent.press(await screen.findByRole('button', { name: 'Sign out of Kroger' }));
  expect(api.signOutKroger).toHaveBeenCalledWith('saved');
  expect(await SecureStore.getItemAsync('meal-planner.kroger-session')).toBeNull();
});
