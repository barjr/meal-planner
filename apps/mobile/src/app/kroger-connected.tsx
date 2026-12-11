import { Redirect } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

// Finishes the Kroger sign-in on web, where the browser returns to this page.
WebBrowser.maybeCompleteAuthSession();

/**
 * Where Kroger sign-in sends the shopper back to. The sign-in sheet usually catches
 * this link itself; if the phone opens it as a page instead, go back to the list.
 */
export default function KrogerConnected() {
  return <Redirect href="/shopping" />;
}
