import { formatCents, MEAL_TYPES, type MealType } from '@meal-planner/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Selection, SwapOption } from '../api/types';
import { TotalsBar } from '../components/TotalsBar';
import { Badge, Banner } from '../components/ui';
import { useApp } from '../state/AppState';
import { recipeHref } from '../state/discoverPlan';
import { colors, DAY_NAMES, fonts, radius, space, text } from '../theme';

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
    snack: [...selection.snack],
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
      .swapOptions(planRequest(), current.selection, { day, meal })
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
      const res = await api.evaluatePlan(planRequest(), selection);
      setPlan({ ...res, warnings: [] });
      router.back();
    } catch (err) {
      setError((err as Error).message);
      setSaving(null);
    }
  }

  const shown = preview ?? options?.find((o) => o.isCurrent) ?? null;
  const currentLeft =
    options?.find((o) => o.isCurrent)?.budgetLeftCents ?? current.plan.budgetLeftCents;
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
            compareToCents={preview && !preview.isCurrent ? currentLeft : undefined}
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
        !options && !error ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />
        ) : undefined
      }
      contentContainerStyle={{ paddingBottom: space.xxl * 2 }}
      renderItem={({ item }) => {
        const selected = preview?.recipeId === item.recipeId;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.name}${item.isCurrent ? ', current choice' : ''}${item.overBudget ? ', over budget' : ''}`}
            accessibilityState={{ selected }}
            onPress={() => (selected ? choose(item) : setPreview(item))}
            style={({ pressed }) => [
              styles.option,
              item.overBudget && styles.over,
              selected && styles.selected,
              pressed && !selected && { opacity: 0.85 },
            ]}
          >
            <View style={styles.optionText}>
              <View style={styles.nameRow}>
                <Text style={styles.name}>{item.name}</Text>
                {item.isCurrent && <Badge label="Current" />}
              </View>
              <Text style={item.overBudget ? styles.overText : text.muted}>
                {item.overBudget
                  ? `Over budget by ${formatCents(-item.budgetLeftCents)}`
                  : `${formatCents(item.budgetLeftCents)} left`}
                {' · '}
                {Math.round(item.caloriesPlanned).toLocaleString('en-US')} cal planned
              </Text>
              {selected && !item.isCurrent && <Text style={styles.hint}>Tap again to swap</Text>}
            </View>
            {saving === item.recipeId ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`View ${item.name} recipe`}
                onPress={() => router.push(recipeHref(item.recipeId))}
                hitSlop={8}
                style={styles.linkButton}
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
  caption: { paddingHorizontal: space.lg + 4, paddingVertical: space.sm },
  option: {
    marginHorizontal: space.lg,
    marginTop: space.sm + 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md + 2,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  over: { backgroundColor: colors.warningSurface, borderColor: colors.warningBorder },
  selected: { borderColor: colors.primary, borderWidth: 2, padding: space.md + 1 },
  optionText: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  name: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  overText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.warning },
  hint: { fontFamily: fonts.semibold, fontSize: 12, color: colors.primary },
  linkButton: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  link: { fontFamily: fonts.semibold, fontSize: 13, color: colors.primaryPressed },
});
