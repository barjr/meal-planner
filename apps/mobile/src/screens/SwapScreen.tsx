import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCents, MEAL_TYPES, type MealType } from '@meal-planner/core';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Selection, SwapOption } from '../api/types';
import { TotalsBar } from '../components/TotalsBar';
import { Badge, Banner, Button } from '../components/ui';
import { useApp } from '../state/AppState';
import { recipeHref } from '../state/discoverPlan';
import { colors, DAY_FULL_NAMES, fonts, radius, space, text } from '../theme';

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

/**
 * How an option changes the week against the current choice, e.g. "Saves $0.59 · +40 cal".
 * Over-budget options lead with how far over they go instead.
 */
export function optionSummary(
  option: Pick<
    SwapOption,
    'isCurrent' | 'overBudget' | 'budgetLeftCents' | 'caloriesPlanned' | 'proteinPlanned'
  >,
  current: { budgetLeftCents: number; caloriesPlanned: number; proteinPlanned?: number },
): string {
  if (option.isCurrent) return 'In your week now';
  const parts: string[] = [];
  const cents = option.budgetLeftCents - current.budgetLeftCents;
  if (option.overBudget) {
    parts.push(`Over budget by ${formatCents(-option.budgetLeftCents)}`);
    // Still say when it's the cheaper way to be over, e.g. when the week already is.
    if (cents > 0) parts.push(`saves ${formatCents(cents)}`);
  } else if (cents > 0) parts.push(`Saves ${formatCents(cents)}`);
  else if (cents < 0) parts.push(`Costs ${formatCents(-cents)} more`);
  else parts.push('Same cost');
  const cal = Math.round(option.caloriesPlanned - current.caloriesPlanned);
  parts.push(
    cal === 0
      ? 'same calories'
      : `${cal > 0 ? '+' : '−'}${Math.abs(cal).toLocaleString('en-US')} cal`,
  );
  // Protein only matters to households with a goal; `current.proteinPlanned` is set then.
  if (current.proteinPlanned !== undefined && option.proteinPlanned !== undefined) {
    const g = Math.round(option.proteinPlanned - current.proteinPlanned);
    if (g !== 0) parts.push(`${g > 0 ? '+' : '−'}${Math.abs(g)} g protein this week`);
  }
  return parts.join(' · ');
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

  // "Friday dinner": the slot being swapped, named in the header.
  const dayName = DAY_FULL_NAMES[day];
  const title = dayName ? `${dayName} ${meal}` : 'Swap a meal';
  const header = <Stack.Screen options={{ title }} />;

  if (!current) {
    return (
      <View style={styles.page}>
        {header}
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
  const currentOption = options?.find((o) => o.isCurrent);
  const hasGoals = current.plan.members.some((m) => m.targetMacros);
  const now = {
    budgetLeftCents: currentOption?.budgetLeftCents ?? current.plan.budgetLeftCents,
    caloriesPlanned: currentOption?.caloriesPlanned ?? current.plan.caloriesPlanned,
    proteinPlanned: hasGoals ? currentOption?.proteinPlanned : undefined,
  };
  return (
    // Totals stay pinned at the top; automatic insets keep the list below the header.
    <>
      {header}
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
              compareToCents={preview && !preview.isCurrent ? now.budgetLeftCents : undefined}
            />
            <Text style={[text.muted, styles.caption]}>Tap a recipe to see your new totals.</Text>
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
            // The preview area, the recipe link and the Swap button are siblings, never
            // nested, so screen readers reach each one and web gets valid markup.
            <View
              style={[styles.option, item.overBudget && styles.over, selected && styles.selected]}
            >
              <View style={styles.optionRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}${item.isCurrent ? ', current choice' : ''}: ${optionSummary(item, now)}`}
                  accessibilityHint={item.isCurrent ? undefined : 'Shows your new totals'}
                  accessibilityState={{ selected }}
                  onPress={() => setPreview(item)}
                  style={({ pressed }) => [
                    styles.optionText,
                    pressed && !selected && { opacity: 0.7 },
                  ]}
                >
                  <View style={styles.nameRow}>
                    <Text style={styles.name}>{item.name}</Text>
                    {item.isCurrent && <Badge label="Current" />}
                  </View>
                  <Text style={item.overBudget ? styles.overText : text.muted}>
                    {optionSummary(item, now)}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={`View ${item.name} recipe`}
                  onPress={() => router.push(recipeHref(item.recipeId))}
                  hitSlop={8}
                  style={styles.linkButton}
                >
                  <Text style={styles.link}>Recipe</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.primary} />
                </Pressable>
              </View>
              {selected && !item.isCurrent && (
                <Button
                  label={`Swap to ${item.name}`}
                  onPress={() => void choose(item)}
                  busy={saving === item.recipeId}
                />
              )}
            </View>
          );
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg },
  caption: { paddingHorizontal: space.lg + 4, paddingVertical: space.sm },
  option: {
    marginHorizontal: space.lg,
    marginTop: space.sm + 2,
    gap: space.md,
    padding: space.md + 2,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  over: { backgroundColor: colors.dangerSurface, borderColor: '#F7CACA' },
  selected: { borderColor: colors.primary, borderWidth: 2, padding: space.md + 1 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  optionText: { flex: 1, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  name: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  overText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },
  // A quiet text link, so the rows' names and numbers lead rather than a column of pills.
  linkButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
});
