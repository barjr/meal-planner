import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCents, isGoal, MEAL_TYPES, type MealType } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Meal, Selection } from '../api/types';
import { confirmDestructive } from '../components/confirm';
import { MacroProgress } from '../components/MacroProgress';
import { TotalsBar } from '../components/TotalsBar';
import { Badge, Banner, Button, Card, EmptyState } from '../components/ui';
import { isProfileComplete, useApp } from '../state/AppState';
import { spoonacularIdOf } from '../state/discoverPlan';
import { GOAL_LABELS } from '../state/goals';
import { colors, DAY_FULL_NAMES, DAY_NAMES, fonts, radius, space, text } from '../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** The dates of this week, Monday first, in the device's local time zone. */
export function weekDates(now: Date = new Date()): Date[] {
  const monday = now.getDate() - todayIndex(now);
  return [0, 1, 2, 3, 4, 5, 6].map((d) => new Date(now.getFullYear(), now.getMonth(), monday + d));
}

/** The plan's day index (0 = Monday) for a date, today by default. */
export function todayIndex(date: Date = new Date()): number {
  return (date.getDay() + 6) % 7;
}

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};

/**
 * "1 serving = 440 cal · 3 tacos": what each person eats at this meal. Falls back to
 * calories ÷ servings for a plan from an API that predates per-serving calories.
 */
export function servingLabel(
  meal: Pick<Meal, 'caloriesPerServing' | 'servingSize' | 'calories' | 'servings'>,
): string {
  const perServing =
    typeof meal.caloriesPerServing === 'number'
      ? meal.caloriesPerServing
      : meal.servings > 0
        ? Math.round(meal.calories / meal.servings)
        : null;
  const cal =
    perServing === null ? '1 serving' : `1 serving = ${perServing.toLocaleString('en-US')} cal`;
  return meal.servingSize ? `${cal} · ${meal.servingSize}` : cal;
}

/** One quiet tile for every meal: the status colors stay free for warnings and errors. */
const MEAL_ICONS: Record<MealType, IconName> = {
  breakfast: 'sunny-outline',
  lunch: 'leaf-outline',
  dinner: 'restaurant-outline',
  snack: 'nutrition-outline',
};

function snackCount(n: number): string {
  return n === 0 ? 'no snacks' : n === 1 ? '1 snack a day' : `${n} snacks a day`;
}

/** "Sam 2, Kid 1": who eats how many servings of the day's snack. */
function snackEaters(members: ReadonlyArray<{ name: string; snacksPerDay: number }>): string {
  return members
    .filter((m) => m.snacksPerDay > 0)
    .map((m) => `${m.name} ${m.snacksPerDay}`)
    .join(', ');
}

/** A fresh seed for the planner, so each new week is a different combination. */
export function newSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** Every recipe a week uses, once each. Leftover lunches (null) aren't recipes. */
export function recipeIdsOf(selection: Selection | null | undefined): string[] {
  if (!selection) return [];
  const all = [...selection.breakfast, ...selection.lunch, ...selection.dinner, ...selection.snack];
  return [...new Set(all.filter((id): id is string => id !== null))];
}

function MealRow({
  meal,
  eaters,
  onPress,
}: {
  meal: Meal;
  /** For a snack: who eats how many servings. */
  eaters?: string;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${DAY_NAMES[meal.day]} ${meal.meal}: ${meal.name}${meal.isLeftover ? ', leftovers' : ''}. Tap to swap.`}
      onPress={onPress}
      style={({ pressed }) => [styles.meal, pressed && styles.mealPressed]}
    >
      <View style={styles.mealIcon}>
        <Ionicons name={MEAL_ICONS[meal.meal]} size={20} color={colors.primaryPressed} />
      </View>
      <View style={styles.mealText}>
        <View style={styles.mealLabelRow}>
          <Text style={text.overline}>{MEAL_LABELS[meal.meal]}</Text>
          {meal.isLeftover && <Badge label="Leftovers" />}
          {spoonacularIdOf(meal.recipeId) !== null && <Badge label="Discover" tone="primary" />}
        </View>
        <Text style={styles.mealName}>{meal.name}</Text>
        <Text style={text.muted}>
          {meal.isLeftover ? 'Leftovers from last night · ' : ''}
          {servingLabel(meal)}
        </Text>
        {eaters ? <Text style={text.muted}>Servings: {eaters}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
    </Pressable>
  );
}

export function WeekScreen() {
  const router = useRouter();
  const { state, api, setPlan, planRequest, restorePlan } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Open on today's weekday; the choice stays put while you swap meals and come back.
  const today = todayIndex();
  const [activeDay, setActiveDay] = useState(today);
  const dates = weekDates();
  const current = state.plan;

  // A new week replaces every meal, swaps included, so ask before throwing them away.
  function confirmNewWeek() {
    confirmDestructive({
      title: 'Plan a new week?',
      message: 'This replaces all your meals, including the ones you swapped.',
      confirmLabel: 'Replace week',
      onConfirm: () => void generate(),
    });
  }

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      // A fresh seed, plus the recipes of the week being replaced to lean away from,
      // so each new week is a different set of meals that still fits the budget.
      const previous = current?.selection ?? state.pendingSelection;
      setPlan(
        await api.createPlan({
          ...planRequest(),
          seed: newSeed(),
          avoidRecipeIds: recipeIdsOf(previous),
        }),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!isProfileComplete(state.profile)) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <EmptyState
          title="Welcome"
          body="Tell us your budget, who's eating and your Kroger store, and we'll plan your week."
        >
          <Button label="Set up household" onPress={() => router.navigate('/setup')} />
        </EmptyState>
      </ScrollView>
    );
  }

  if (!current && state.pendingSelection) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ flexGrow: 1 }}
      >
        {state.restoreError ? (
          <EmptyState
            title="Couldn't update your week"
            body="Weeks with Discover recipes are priced again each time you open the app."
          >
            <Banner tone="danger">{state.restoreError}</Banner>
            <Button label="Try again" onPress={() => void restorePlan()} />
            <Button
              label="Plan a new week"
              variant="secondary"
              onPress={confirmNewWeek}
              busy={busy}
            />
          </EmptyState>
        ) : (
          <EmptyState title="Updating your week" body="Getting today's prices for your recipes.">
            <ActivityIndicator color={colors.primary} />
          </EmptyState>
        )}
      </ScrollView>
    );
  }

  if (!current) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <EmptyState
          title="Plan your week"
          body={`We'll pick 21 meals and daily snacks that fit your ${formatCents(state.profile.budgetCents)} budget at ${state.profile.store?.name ?? 'your store'}.`}
        >
          {error && <Banner tone="danger">{error}</Banner>}
          <Button label="Plan my week" onPress={generate} busy={busy} />
        </EmptyState>
      </ScrollView>
    );
  }

  const { plan, warnings = [], notPriced = [] } = current;
  return (
    // The totals card is the first child of the scroll view and sticks to the top, and
    // automatic content insets keep everything below the navigation header.
    <ScrollView
      testID="week-scroll"
      contentInsetAdjustmentBehavior="automatic"
      stickyHeaderIndices={[0]}
      contentContainerStyle={{ paddingBottom: space.xxl * 2 }}
    >
      <TotalsBar
        budgetLeftCents={plan.budgetLeftCents}
        caloriesPlanned={plan.caloriesPlanned}
        calorieTarget={plan.calorieTarget}
        budgetCents={plan.budgetCents}
      />
      <View style={styles.page}>
        {!plan.withinBudget && (
          <Banner tone="danger">
            This plan is {formatCents(-plan.budgetLeftCents)} over your budget. Swap a meal for a
            cheaper one.
          </Banner>
        )}
        {warnings.map((w) => (
          <Banner key={w}>{w}</Banner>
        ))}
        {notPriced.map((n) => (
          <Banner key={n.recipeId}>
            Not in the total for {n.name}: {n.ingredients.join(', ')}. We couldn't find{' '}
            {n.ingredients.length === 1 ? 'it' : 'them'} at your store, so buy{' '}
            {n.ingredients.length === 1 ? 'it' : 'them'} separately.
          </Banner>
        ))}
        {error && <Banner tone="danger">{error}</Banner>}

        <View style={styles.days} accessibilityRole="tablist">
          {DAY_NAMES.map((day, d) => {
            const on = d === activeDay;
            const isToday = d === today;
            return (
              <Pressable
                key={day}
                accessibilityRole="tab"
                accessibilityLabel={`Show ${DAY_FULL_NAMES[d]} ${dates[d]!.getDate()}${isToday ? ', today' : ''}`}
                accessibilityState={{ selected: on }}
                onPress={() => setActiveDay(d)}
                style={[styles.day, isToday && styles.dayToday, on && styles.dayActive]}
              >
                <Text
                  style={[
                    styles.dayName,
                    isToday && styles.dayNameToday,
                    on && styles.dayTextActive,
                  ]}
                >
                  {day}
                </Text>
                <Text style={[styles.dayNumber, on && styles.dayTextActive]}>
                  {dates[d]!.getDate()}
                </Text>
                <View
                  style={[
                    styles.todayDot,
                    isToday && { backgroundColor: on ? colors.inkBar : colors.primary },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        <View style={styles.daySection}>
          <View style={styles.dayHeadingRow}>
            <Text style={styles.dayHeading}>
              {DAY_FULL_NAMES[activeDay]},{' '}
              {dates[activeDay]!.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            </Text>
            {activeDay === today && <Badge label="Today" tone="primary" />}
          </View>
          <View style={styles.dayCard}>
            {MEAL_TYPES.map((meal, i) => {
              const m = plan.meals.find((x) => x.day === activeDay && x.meal === meal);
              // A snack nobody needs (everyone is at their target already) is hidden.
              if (!m || (meal === 'snack' && m.servings === 0)) return null;
              return (
                <View key={meal} style={i > 0 && styles.divider}>
                  <MealRow
                    meal={m}
                    eaters={meal === 'snack' ? snackEaters(plan.members) : undefined}
                    onPress={() => router.push(`/swap/${activeDay}/${meal}`)}
                  />
                </View>
              );
            })}
          </View>
        </View>

        <Card>
          <Text style={text.overline}>Who's eating this week</Text>
          {plan.members.map((m) => (
            <View key={m.name}>
              <Text style={text.muted}>
                {m.name}
                {m.goal && isGoal(m.goal) ? ` (${GOAL_LABELS[m.goal].toLowerCase()})` : ''}:{' '}
                {snackCount(m.snacksPerDay)} · {m.plannedCalories.toLocaleString('en-US')} of{' '}
                {m.targetCalories.toLocaleString('en-US')} cal
              </Text>
              <MacroProgress member={m} />
            </View>
          ))}
          {plan.members.some((m) => m.targetMacros) && (
            <Text style={styles.macroNote}>
              Macros are grams a day against each goal. Plans cover about 90% of the day, leaving
              room for drinks and extras.
            </Text>
          )}
        </Card>

        <Button label="Plan a new week" variant="secondary" onPress={confirmNewWeek} busy={busy} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  macroNote: { fontFamily: fonts.regular, fontSize: 12, color: colors.subtle },
  page: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.lg },
  days: { flexDirection: 'row', gap: 6 },
  day: {
    flex: 1,
    minHeight: 60,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Today keeps an emerald outline and dot whether or not it's the selected day.
  dayToday: { borderColor: colors.primary, borderWidth: 1.5 },
  dayActive: { backgroundColor: colors.text, borderColor: colors.text },
  dayName: { fontFamily: fonts.medium, fontSize: 11, color: colors.muted },
  dayNameToday: { fontFamily: fonts.semibold, color: colors.primary },
  dayNumber: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
  dayTextActive: { color: colors.surface },
  todayDot: { width: 5, height: 5, borderRadius: 3, marginTop: 2 },
  dayHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  daySection: { gap: space.sm },
  dayHeading: {
    fontFamily: fonts.displayBold,
    fontSize: 18,
    color: colors.text,
    paddingHorizontal: 4,
  },
  dayCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  divider: { borderTopWidth: 1, borderColor: colors.surfaceMuted },
  meal: { flexDirection: 'row', alignItems: 'center', padding: space.md + 2, gap: space.md + 2 },
  mealPressed: { backgroundColor: colors.background },
  mealIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealText: { flex: 1, gap: 3 },
  mealLabelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mealName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
});
