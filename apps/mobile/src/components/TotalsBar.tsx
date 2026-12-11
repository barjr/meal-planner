import { formatCents } from '@meal-planner/core';
import { StyleSheet, Text, View } from 'react-native';
import { colors, space, text } from '../theme';

/** Running "budget left" and "calories planned", shown on the week and swap screens. */
export function TotalsBar({
  budgetLeftCents,
  caloriesPlanned,
  calorieTarget,
}: {
  budgetLeftCents: number;
  caloriesPlanned: number;
  calorieTarget: number;
}) {
  const over = budgetLeftCents < 0;
  const pct = calorieTarget > 0 ? Math.round((caloriesPlanned / calorieTarget) * 100) : 0;
  return (
    <View style={styles.bar} accessibilityLabel="Plan totals">
      <View style={styles.cell}>
        <Text style={text.muted}>{over ? 'Over budget' : 'Budget left'}</Text>
        <Text testID="budget-left" style={[styles.value, over && { color: colors.danger }]}>
          {formatCents(Math.abs(budgetLeftCents))}
        </Text>
      </View>
      <View style={styles.cell}>
        <Text style={text.muted}>Calories planned</Text>
        <Text testID="calories-planned" style={styles.value}>
          {Math.round(caloriesPlanned).toLocaleString('en-US')}
        </Text>
        <Text style={text.muted}>{pct}% of target</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: space.md,
    gap: space.md,
  },
  cell: { flex: 1 },
  value: { fontSize: 20, fontWeight: '700', color: colors.text },
});
