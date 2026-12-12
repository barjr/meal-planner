import AsyncStorage from '@react-native-async-storage/async-storage';
import { dailyTargets, type DailyTargets } from '@meal-planner/core';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { MEAL_TYPES, type MealType } from '@meal-planner/core';
import { AppState as RNAppState } from 'react-native';
import type { Member } from '../api/types';

/**
 * What people actually ate, kept on the phone like the household profile (there are no
 * accounts in v1). Entries name the person by their household name.
 */

export interface Nutrition {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface LogEntry {
  id: string;
  /** Local calendar day, "YYYY-MM-DD". */
  date: string;
  /** Household member's name. */
  member: string;
  name: string;
  /** Servings eaten; nutrition is per serving. */
  servings: number;
  nutrition: Nutrition;
  /** Set when logged from a planned meal. */
  recipeId?: string;
  /** Which of the day's planned meals it was, when logged from the plan. */
  meal?: MealType;
  /** ISO time it was logged, for ordering. */
  loggedAt: string;
}

export const LOG_STORAGE_KEY = 'meal-planner/food-log/v1';
/** Days of history kept on the phone. */
export const KEEP_DAYS = 90;

const ZERO: Nutrition = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** "2026-12-12" for a date in the phone's time zone. */
export function dayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Calories and macros eaten by one person on one day. */
export function totalsFor(entries: readonly LogEntry[], date: string, member: string): Nutrition {
  return entries
    .filter((e) => e.date === date && e.member === member)
    .reduce(
      (sum, e) => ({
        calories: sum.calories + e.nutrition.calories * e.servings,
        proteinG: sum.proteinG + e.nutrition.proteinG * e.servings,
        carbsG: sum.carbsG + e.nutrition.carbsG * e.servings,
        fatG: sum.fatG + e.nutrition.fatG * e.servings,
      }),
      ZERO,
    );
}

/** One person's entries for a day, oldest first. */
export function entriesFor(entries: readonly LogEntry[], date: string, member: string): LogEntry[] {
  return entries
    .filter((e) => e.date === date && e.member === member)
    .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
}

/** Drops entries older than KEEP_DAYS before `today`. */
export function pruned(entries: readonly LogEntry[], today: Date = new Date()): LogEntry[] {
  const cutoff = dayKey(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - KEEP_DAYS),
  );
  return entries.filter((e) => e.date >= cutoff);
}

/**
 * A person's daily targets: from their goal, or just their calories without one (macros
 * then have no target and show as eaten only).
 */
export function targetsFor(member: Member): DailyTargets | { calories: number } {
  return member.goal
    ? dailyTargets(member.dailyCalories, member.goal)
    : { calories: member.dailyCalories };
}

const amount = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Whether a stored value looks like a log entry, so a bad save can't crash the app. */
export function isEntry(e: unknown): e is LogEntry {
  const x = e as LogEntry;
  return (
    !!x &&
    typeof x.id === 'string' &&
    typeof x.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(x.date) &&
    typeof x.member === 'string' &&
    typeof x.name === 'string' &&
    amount(x.servings) &&
    x.servings > 0 &&
    typeof x.loggedAt === 'string' &&
    (x.meal === undefined || (MEAL_TYPES as readonly string[]).includes(x.meal)) &&
    (x.recipeId === undefined || typeof x.recipeId === 'string') &&
    !!x.nutrition &&
    (['calories', 'proteinG', 'carbsG', 'fatG'] as const).every((k) => amount(x.nutrition[k]))
  );
}

/** Milliseconds from `now` until the next local midnight. */
export function msUntilMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

/**
 * Today's date, kept current: it moves on at midnight and when the app comes back to
 * the foreground, so a screen left open doesn't log onto yesterday.
 */
export function useToday(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), msUntilMidnight(now) + 1000);
    return () => clearTimeout(timer);
  }, [now]);
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (s) => {
      if (s === 'active') setNow(new Date());
    });
    return () => sub.remove();
  }, []);
  return now;
}

let counter = 0;
function newId(): string {
  return `${Date.now().toString(36)}-${(counter++).toString(36)}`;
}

interface FoodLogValue {
  loaded: boolean;
  entries: LogEntry[];
  add(entry: Omit<LogEntry, 'id' | 'loggedAt'>): void;
  remove(id: string): void;
}

const FoodLogContext = createContext<FoodLogValue | null>(null);

export function FoodLogProvider({
  children,
  initialEntries,
}: {
  children: ReactNode;
  /** For tests: start loaded with these entries instead of reading storage. */
  initialEntries?: LogEntry[];
}) {
  const [entries, setEntries] = useState<LogEntry[]>(initialEntries ?? []);
  const [loaded, setLoaded] = useState(initialEntries !== undefined);
  // Only save once the stored log was read (or found unreadable as JSON). If reading
  // failed outright, saving would write over history we never saw.
  const canSave = useRef(initialEntries !== undefined);

  useEffect(() => {
    if (loaded) return;
    AsyncStorage.getItem(LOG_STORAGE_KEY)
      .then((raw) => {
        let saved: unknown = [];
        try {
          saved = raw ? JSON.parse(raw) : [];
        } catch {
          // Corrupt JSON can't be recovered; start afresh.
        }
        canSave.current = true;
        const stored = pruned(Array.isArray(saved) ? saved.filter(isEntry) : []);
        // Keep anything added while the read was in flight.
        setEntries((current) => [...stored, ...current]);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [loaded]);

  useEffect(() => {
    if (!loaded || !canSave.current) return;
    AsyncStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(entries)).catch(() => {});
  }, [loaded, entries]);

  const add = useCallback((entry: Omit<LogEntry, 'id' | 'loggedAt'>) => {
    setEntries((es) => [...es, { ...entry, id: newId(), loggedAt: new Date().toISOString() }]);
  }, []);
  const remove = useCallback((id: string) => {
    setEntries((es) => es.filter((e) => e.id !== id));
  }, []);

  const value = useMemo(() => ({ loaded, entries, add, remove }), [loaded, entries, add, remove]);
  return <FoodLogContext.Provider value={value}>{children}</FoodLogContext.Provider>;
}

export function useFoodLog(): FoodLogValue {
  const v = useContext(FoodLogContext);
  if (!v) throw new Error('useFoodLog must be used inside FoodLogProvider');
  return v;
}
