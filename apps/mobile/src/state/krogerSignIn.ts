import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { Api } from '../api/client';
import { saveKrogerSession } from './krogerSession';

/** The deep link Kroger sign-in returns to; see app/kroger-connected.tsx. */
export const RETURN_PATH = 'kroger-connected';

export class SignInCancelled extends Error {}

/**
 * Signs the shopper in with Kroger in the phone's browser and saves the session our
 * server hands back. Throws SignInCancelled if they back out.
 */
export async function signInToKroger(api: Api): Promise<string> {
  const returnTo = Linking.createURL(RETURN_PATH);
  const auth = await WebBrowser.openAuthSessionAsync(api.krogerConnectUrl(returnTo), returnTo);
  if (auth.type !== 'success') throw new SignInCancelled();
  const params = Linking.parse(auth.url).queryParams ?? {};
  if (typeof params.code !== 'string') {
    throw params.error === 'cancelled'
      ? new SignInCancelled()
      : new Error("Kroger sign-in didn't finish. Try again.");
  }
  const sessionId = await api.exchangeKrogerCode(params.code);
  await saveKrogerSession(sessionId);
  return sessionId;
}
