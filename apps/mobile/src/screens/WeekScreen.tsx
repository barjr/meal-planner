import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCents, MEAL_TYPES, type MealType } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentProps } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import type { Meal } from '../api/types';
import { Odometer } from '../components/Odometer';
import { TotalsBar } from '../components/TotalsBar';
import { Badge, Banner, Button, Card, EmptyState } from '../components/ui';
import { isProfileComplete, useApp } from '../state/AppState';
import { colors, DAY_NAMES, fonts, radius, space, text } from '../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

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

const MEAL_ICONS: Record<MealType, { name: IconName; color: string; background: string }> = {
  breakfast: { name: 'sunny-outline', color: colors.warning, background: colors.warningSurface },
  lunch: { name: 'leaf-outline', color: colors.primary, background: colors.primarySoft },
  dinner: { name: 'restaurant-outline', color: colors.info, background: colors.infoSurface },
  snack: { name: 'nutrition-outline', color: colors.danger, background: colors.dangerSurface },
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
  const icon = MEAL_ICONS[meal.meal];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${DAY_NAMES[meal.day]} ${meal.meal}: ${meal.name}${meal.isLeftover ? ', leftovers' : ''}. Tap to swap.`}
      onPress={onPress}
      style={({ pressed }) => [styles.meal, pressed && styles.mealPressed]}
    >
      <View style={[styles.mealIcon, { backgroundColor: icon.background }]}>
        <Ionicons name={icon.name} size={20} color={icon.color} />
      </View>
      <View style={styles.mealText}>
        <View style={styles.mealLabelRow}>
          <Text style={text.overline}>{MEAL_LABELS[meal.meal]}</Text>
          {meal.isLeftover && <Badge label="Leftovers" />}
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
  const { state, api, setPlan, planRequest } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeDay, setActiveDay] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const dayOffsets = useRef<number[]>([]);
  const current = state.plan;

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      setPlan(await api.createPlan(planRequest()));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function jumpTo(day: number) {
    setActiveDay(day);
    const y = dayOffsets.current[day];
    // Leave room for the pinned totals card above the day.
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 150), animated: true });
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

  const { plan, warnings = [] } = current;
  return (
    // The totals card is the first child of the scroll view and sticks to the top, and
    // automatic content insets keep everything below the navigation header.
    <ScrollView
      ref={scrollRef}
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
        {error && <Banner tone="danger">{error}</Banner>}

        <Card>
          <Text style={text.overline}>Spent this week</Text>
          <Odometer
            value={`${formatCents(plan.costCents)} of ${formatCents(plan.budgetCents)}`}
            style={text.figure}
          />
          {plan.members.map((m) => (
            <Text key={m.name} style={text.muted}>
              {m.name}: {snackCount(m.snacksPerDay)} · {m.plannedCalories.toLocaleString('en-US')}{' '}
              of {m.targetCalories.toLocaleString('en-US')} cal this week
            </Text>
          ))}
        </Card>

        <View style={styles.days} accessibilityRole="tablist">
          {DAY_NAMES.map((day, d) => {
            const on = d === activeDay;
            return (
              <Pressable
                key={day}
                accessibilityRole="tab"
                accessibilityLabel={`Jump to ${day}`}
                accessibilityState={{ selected: on }}
                onPress={() => jumpTo(d)}
                style={[styles.day, on && styles.dayActive]}
              >
                <Text style={[styles.dayText, on && styles.dayTextActive]}>{day}</Text>
              </Pressable>
            );
          })}
        </View>

        {DAY_NAMES.map((day, d) => (
          <View
            key={day}
            style={styles.daySection}
            onLayout={(e) => {
              dayOffsets.current[d] = e.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.dayHeading}>{day}</Text>
            <View style={styles.dayCard}>
              {MEAL_TYPES.map((meal, i) => {
                const m = plan.meals.find((x) => x.day === d && x.meal === meal);
                // A snack nobody needs (everyone is at their target already) is hidden.
                if (!m || (meal === 'snack' && m.servings === 0)) return null;
                return (
                  <View key={meal} style={i > 0 && styles.divider}>
                    <MealRow
                      meal={m}
                      eaters={meal === 'snack' ? snackEaters(plan.members) : undefined}
                      onPress={() => router.push(`/swap/${d}/${meal}`)}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        ))}

        <Button label="Plan a new week" variant="secondary" onPress={generate} busy={busy} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.lg },
  days: { flexDirection: 'row', gap: 6 },
  day: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayActive: { backgroundColor: colors.text, borderColor: colors.text },
  dayText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  dayTextActive: { color: colors.surface },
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealText: { flex: 1, gap: 3 },
  mealLabelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mealName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
});
