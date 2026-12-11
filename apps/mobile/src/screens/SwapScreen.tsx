import { formatCents, MEAL_TYPES, type MealType } from '@meal-planner/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Selection, SwapOption } from '../api/types';
import { TotalsBar } from '../components/TotalsBar';
import { Banner } from '../components/ui';
import { useApp } from '../state/AppState';
import { colors, DAY_NAMES, space, text } from '../theme';

export function withSwap(
  selection: Selection,
  day: number,
  meal: MealType,
  recipeId: string,
): Selection {
  const next: Selection = {
    breakfast: [...selection.breakfast],
    lunch: [...selection.lunch],
    dinner: [...selection.dinner],
  };
  if (meal === 'lunch') next.lunch[day] = recipeId;
  else next[meal][day] = recipeId;
  return next;
}

export function SwapScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ day: string; meal: string }>();
  const day = Number(params.day);
  const meal = MEAL_TYPES.find((m) => m === params.meal) ?? 'dinner';
  const { state, api, setPlan, planRequest } = useApp();
  const current = state.plan;

  const [options, setOptions] = useState<SwapOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [preview, setPreview] = useState<SwapOption | null>(null);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    api
      .swapOptions(planRequest(), current.selection, current.plan.portionScale, { day, meal })
      .then((o) => !cancelled && setOptions(o))
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
    // Load once per slot; the plan only changes when we leave this screen.
  }, [day, meal]);

  if (!current) {
    return (
      <View style={styles.page}>
        <Text style={text.body}>No plan yet.</Text>
      </View>
    );
  }

  async function choose(option: SwapOption) {
    if (!current || option.isCurrent) {
      router.back();
      return;
    }
    setSaving(option.recipeId);
    try {
      const selection = withSwap(current.selection, day, meal, option.recipeId);
      const res = await api.evaluatePlan(planRequest(), selection, current.plan.portionScale);
      setPlan({ ...res, warnings: [] });
      router.back();
    } catch (err) {
      setError((err as Error).message);
      setSaving(null);
    }
  }

  const shown = preview ?? options?.find((o) => o.isCurrent) ?? null;
  return (
    // Totals stay pinned at the top; automatic insets keep the list below the header.
    <FlatList
      testID="swap-list"
      contentInsetAdjustmentBehavior="automatic"
      stickyHeaderIndices={[0]}
      data={options ?? []}
      keyExtractor={(o) => o.recipeId}
      ListHeaderComponent={
        <View style={{ backgroundColor: colors.background }}>
          <TotalsBar
            budgetLeftCents={shown?.budgetLeftCents ?? current.plan.budgetLeftCents}
            caloriesPlanned={shown?.caloriesPlanned ?? current.plan.caloriesPlanned}
            calorieTarget={current.plan.calorieTarget}
          />
          <Text style={[text.muted, styles.caption]}>
            {DAY_NAMES[day]} {meal}. Tap a recipe to see the new totals, tap again to swap.
          </Text>
          {error && (
            <View style={styles.caption}>
              <Banner tone="danger">{error}</Banner>
            </View>
          )}
        </View>
      }
      ListEmptyComponent={
        !options && !error ? <ActivityIndicator style={{ marginTop: space.xl }} /> : undefined
      }
      contentContainerStyle={{ paddingBottom: space.xl * 2 }}
      renderItem={({ item }) => {
        const selected = preview?.recipeId === item.recipeId;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.name}${item.isCurrent ? ', current choice' : ''}${item.overBudget ? ', over budget' : ''}`}
            accessibilityState={{ selected }}
            onPress={() => (selected ? choose(item) : setPreview(item))}
            style={[styles.option, selected && styles.selected, item.overBudget && styles.over]}
          >
            <View style={{ flex: 1 }}>
              <Text style={text.body}>
                {item.name}
                {item.isCurrent ? ' (current)' : ''}
              </Text>
              <Text style={item.overBudget ? text.danger : text.muted}>
                {item.overBudget
                  ? `Over budget by ${formatCents(-item.budgetLeftCents)}`
                  : `${formatCents(item.budgetLeftCents)} left`}
                {' · '}
                {Math.round(item.caloriesPlanned).toLocaleString('en-US')} cal planned
              </Text>
            </View>
            {saving === item.recipeId ? (
              <ActivityIndicator />
            ) : (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`View ${item.name} recipe`}
                onPress={() => router.push(`/recipe/${item.recipeId}`)}
                hitSlop={8}
              >
                <Text style={styles.link}>Recipe</Text>
              </Pressable>
            )}
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg },
  caption: { paddingHorizontal: space.lg, paddingVertical: space.sm },
  option: {
    marginHorizontal: space.lg,
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selected: { borderColor: colors.primary, borderWidth: 2 },
  over: { backgroundColor: colors.dangerSurface },
  link: { color: colors.primary, fontWeight: '600' },
});
