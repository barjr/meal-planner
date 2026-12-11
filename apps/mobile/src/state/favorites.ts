import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import type { DiscoverSummary } from '../api/types';

/**
 * Saved Spoonacular recipes. Only the id, title and image URL are kept, which is all
 * Spoonacular's terms allow us to store; the rest is fetched again when opened.
 * One shared list, so saving on the recipe screen shows up on the Discover tab.
 */
export const FAVORITES_KEY = 'meal-planner/favorites/v1';

let current: DiscoverSummary[] = [];
let loading: Promise<void> | null = null;
const listeners = new Set<(f: DiscoverSummary[]) => void>();

function publish(next: DiscoverSummary[]) {
  current = next;
  for (const l of listeners) l(next);
}

function load(): Promise<void> {
  loading ??= AsyncStorage.getItem(FAVORITES_KEY)
    .then((raw) => {
      if (raw) publish(JSON.parse(raw) as DiscoverSummary[]);
    })
    .catch(() => {});
  return loading;
}

/** For tests: forget the in-memory list so the next hook reads storage again. */
export function resetFavoritesForTests() {
  current = [];
  loading = null;
  listeners.clear();
}

export function useFavorites() {
  const [favorites, setFavorites] = useState(current);

  useEffect(() => {
    listeners.add(setFavorites);
    void load();
    return () => {
      listeners.delete(setFavorites);
    };
  }, []);

  const toggle = useCallback((recipe: DiscoverSummary) => {
    const next = current.some((f) => f.id === recipe.id)
      ? current.filter((f) => f.id !== recipe.id)
      : [{ id: recipe.id, title: recipe.title, image: recipe.image }, ...current];
    publish(next);
    AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const isFavorite = useCallback((id: number) => favorites.some((f) => f.id === id), [favorites]);

  return { favorites, toggle, isFavorite };
}
