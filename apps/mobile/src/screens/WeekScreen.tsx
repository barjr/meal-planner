import { formatCents, MEAL_TYPES, type MealType } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Meal } from '../api/types';
import { TotalsBar } from '../components/TotalsBar';
import { Banner, Button, Card } from '../components/ui';
import { isProfileComplete, useApp } from '../state/AppState';
import { colors, DAY_NAMES, space, text } from '../theme';

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

/** "1 serving = 440 cal · 3 tacos": what each person eats at this meal. */
export function servingLabel(meal: Pick<Meal, 'caloriesPerServing' | 'servingSize'>): string {
  const cal = `1 serving = ${meal.caloriesPerServing.toLocaleString('en-US')} cal`;
  return meal.servingSize ? `${cal} · ${meal.servingSize}` : cal;
}

function MealRow({ meal, onPress }: { meal: Meal; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${DAY_NAMES[meal.day]} ${meal.meal}: ${meal.name}${meal.isLeftover ? ', leftovers' : ''}. Tap to swap.`}
      onPress={onPress}
      style={({ pressed }) => [styles.meal, pressed && { backgroundColor: colors.background }]}
    >
      <Text style={[text.muted, styles.mealLabel]}>{MEAL_LABELS[meal.meal]}</Text>
      <View style={{ flex: 1 }}>
        <Text style={text.body}>{meal.name}</Text>
        <Text style={text.muted}>
          {meal.isLeftover ? 'Leftovers from last night · ' : ''}
          {servingLabel(meal)}
        </Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

export function WeekScreen() {
  const router = useRouter();
  const { state, api, setPlan, planRequest } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  if (!isProfileComplete(state.profile)) {
    return (
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.empty}>
        <Text style={text.title}>Welcome</Text>
        <Text style={[text.body, { textAlign: 'center' }]}>
          Tell us your budget, who's eating and your Kroger store, and we'll plan your week.
        </Text>
        <Button label="Set up household" onPress={() => router.navigate('/setup')} />
      </ScrollView>
    );
  }

  if (!current) {
    return (
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.empty}>
        <Text style={text.title}>Plan your week</Text>
        <Text style={[text.body, { textAlign: 'center' }]}>
          We'll pick 21 meals that fit your {formatCents(state.profile.budgetCents)} budget at{' '}
          {state.profile.store?.name ?? 'your store'}.
        </Text>
        {error && <Banner tone="danger">{error}</Banner>}
        <Button label="Plan my week" onPress={generate} busy={busy} />
      </ScrollView>
    );
  }

  const { plan, warnings = [] } = current;
  return (
    // The totals bar is the first child of the scroll view and sticks to the top, and
    // automatic content insets keep everything below the navigation header.
    <ScrollView
      testID="week-scroll"
      contentInsetAdjustmentBehavior="automatic"
      stickyHeaderIndices={[0]}
      contentContainerStyle={{ paddingBottom: space.xl * 2 }}
    >
      <TotalsBar
        budgetLeftCents={plan.budgetLeftCents}
        caloriesPlanned={plan.caloriesPlanned}
        calorieTarget={plan.calorieTarget}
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
          <Text style={text.heading}>
            {formatCents(plan.costCents)} of {formatCents(plan.budgetCents)}
          </Text>
          {plan.members.map((m) => (
            <Text key={m.name} style={text.muted}>
              {m.name}: {m.plannedCalories.toLocaleString('en-US')} of{' '}
              {m.targetCalories.toLocaleString('en-US')} cal this week
            </Text>
          ))}
        </Card>

        {DAY_NAMES.map((day, d) => (
          <Card key={day} style={{ paddingVertical: space.sm }}>
            <Text style={text.heading}>{day}</Text>
            {MEAL_TYPES.map((meal) => {
              const m = plan.meals.find((x) => x.day === d && x.meal === meal);
              return m ? (
                <MealRow key={meal} meal={m} onPress={() => router.push(`/swap/${d}/${meal}`)} />
              ) : null;
            })}
          </Card>
        ))}

        <Button label="Plan a new week" variant="secondary" onPress={generate} busy={busy} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  empty: { flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.lg },
  meal: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm, gap: space.md },
  mealLabel: { width: 72 },
  chevron: { fontSize: 22, color: colors.muted },
});
