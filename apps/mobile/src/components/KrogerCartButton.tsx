import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../api/client';
import type { CartResult } from '../api/types';
import { useApp } from '../state/AppState';
import { clearKrogerSession, loadKrogerSession, saveKrogerSession } from '../state/krogerSession';
import { colors, fonts, radius, space, text } from '../theme';
import { Banner, Button } from './ui';

/** The deep link Kroger sign-in returns to; see app/kroger-connected.tsx. */
export const RETURN_PATH = 'kroger-connected';

class SignInCancelled extends Error {}

/**
 * "Add to Kroger cart": signs the shopper in with Kroger the first time (in the
 * phone's browser), then sends every item on the list to their cart for pickup.
 */
export function KrogerCartButton({
  items,
}: {
  items: Array<{ productId: string; quantity: number }>;
}) {
  const { api } = useApp();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CartResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    loadKrogerSession()
      .then((id) => setSignedIn(!!id))
      .catch(() => {});
  }, []);

  async function signIn(): Promise<string> {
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

  async function addAll() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      let sessionId = (await loadKrogerSession()) ?? (await signIn());
      try {
        setResult(await api.addToCart(sessionId, items));
      } catch (err) {
        if (!(err instanceof ApiError && err.status === 401)) throw err;
        // The sign-in expired or was revoked: sign in once more and retry.
        await clearKrogerSession();
        sessionId = await signIn();
        setResult(await api.addToCart(sessionId, items));
      }
      setSignedIn(true);
    } catch (err) {
      if (!(err instanceof SignInCancelled)) setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const sessionId = await loadKrogerSession();
    if (sessionId) await api.signOutKroger(sessionId);
    await clearKrogerSession();
    setSignedIn(false);
    setResult(null);
  }

  return (
    <View style={styles.box}>
      <Button
        label={`Add ${items.length} items to Kroger cart`}
        onPress={addAll}
        busy={busy}
        disabled={items.length === 0}
      />
      {error && <Banner tone="danger">{error}</Banner>}
      {result && (
        <View style={styles.result} accessibilityRole="summary">
          <Text style={styles.done}>
            Added {result.added} {result.added === 1 ? 'item' : 'items'} ({result.packages}{' '}
            {result.packages === 1 ? 'package' : 'packages'}) to your Kroger cart for pickup.
          </Text>
          {result.skipped.length > 0 && (
            <Text style={text.muted}>
              Not added, so pick these up yourself:{' '}
              {result.skipped.map((s) => s.name ?? s.productId).join(', ')}.
            </Text>
          )}
          <Text
            accessibilityRole="link"
            style={styles.link}
            onPress={() => Linking.openURL(result.cartUrl)}
          >
            Open your Kroger cart to choose a pickup time
          </Text>
        </View>
      )}
      {signedIn && (
        <Text accessibilityRole="button" style={[text.muted, styles.signOut]} onPress={signOut}>
          Sign out of Kroger
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.sm },
  result: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.xs,
  },
  done: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  link: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  signOut: { textDecorationLine: 'underline', alignSelf: 'flex-start' },
});
