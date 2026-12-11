import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * The session id that lets our server act on the shopper's Kroger cart. It's a
 * secret, so on phones it goes in the Keychain / Keystore. The web preview has no
 * secure storage and falls back to AsyncStorage.
 */
const KEY = 'meal-planner.kroger-session';

export async function loadKrogerSession(): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(KEY);
  return SecureStore.getItemAsync(KEY);
}

export async function saveKrogerSession(id: string): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.setItem(KEY, id);
  return SecureStore.setItemAsync(KEY, id);
}

export async function clearKrogerSession(): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(KEY);
  return SecureStore.deleteItemAsync(KEY);
}
