import { formatCents } from '@meal-planner/core';
import { StyleSheet, Text, View } from 'react-native';
import { Odometer } from './Odometer';
import { colors, fonts, radius, space } from '../theme';

/**
 * Running "budget left" and "calories planned", shown on the week and swap screens.
 * Pass budgetCents to show how much of the budget is spent, as a bar and in words; pass
 * compareToCents to show the change against the current plan while previewing a swap.
 */
export function TotalsBar({
  budgetLeftCents,
  caloriesPlanned,
  calorieTarget,
  budgetCents,
  compareToCents,
}: {
  budgetLeftCents: number;
  caloriesPlanned: number;
  calorieTarget: number;
  budgetCents?: number;
  compareToCents?: number;
}) {
  const over = budgetLeftCents < 0;
  const pct = calorieTarget > 0 ? Math.round((caloriesPlanned / calorieTarget) * 100) : 0;
  const spentCents = budgetCents === undefined ? 0 : budgetCents - budgetLeftCents;
  const spentRatio = budgetCents ? Math.min(1, Math.max(0, spentCents / budgetCents)) : 0;
  const delta = compareToCents === undefined ? 0 : budgetLeftCents - compareToCents;

  let budgetNote: string | null = null;
  if (compareToCents !== undefined && delta !== 0) {
    budgetNote = `${delta > 0 ? '+' : '−'}${formatCents(Math.abs(delta))} vs. now`;
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.card} accessibilityLabel="Plan totals">
        <View style={styles.row}>
          <View style={styles.cell}>
            <Text style={styles.label}>{over ? 'Over budget' : 'Budget left'}</Text>
            <Odometer
              testID="budget-left"
              value={formatCents(Math.abs(budgetLeftCents))}
              style={[styles.value, over && { color: colors.inkDanger }]}
            />
            {budgetNote && (
              <Text
                style={[styles.note, { color: delta > 0 ? colors.inkAccent : colors.inkDanger }]}
              >
                {budgetNote}
              </Text>
            )}
          </View>
          <View style={styles.cell}>
            <Text style={styles.label}>Calories planned</Text>
            <Odometer
              testID="calories-planned"
              value={Math.round(caloriesPlanned).toLocaleString('en-US')}
              style={styles.value}
            />
            <View style={styles.noteRow}>
              <Odometer value={`${pct}%`} style={styles.note} />
              <Text style={styles.note}> of target</Text>
            </View>
          </View>
        </View>
        {budgetCents !== undefined && (
          <View style={styles.spent}>
            <View
              style={styles.track}
              accessibilityRole="progressbar"
              accessibilityLabel="Budget spent"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(spentRatio * 100) }}
            >
              <View
                style={[
                  styles.fill,
                  { width: `${spentRatio * 100}%` },
                  over && { backgroundColor: colors.inkDanger },
                ]}
              />
            </View>
            <Text style={styles.note}>
              {formatCents(spentCents)} of {formatCents(budgetCents)} spent
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The page background behind the card, so list rows don't show around it when pinned.
  wrap: {
    backgroundColor: colors.background,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.sm,
  },
  card: {
    backgroundColor: colors.ink,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
  },
  row: { flexDirection: 'row', gap: space.md },
  cell: { flex: 1, gap: 2 },
  label: { fontFamily: fonts.medium, fontSize: 12, color: colors.inkMuted },
  value: {
    fontFamily: fonts.display,
    fontSize: 24,
    letterSpacing: -0.5,
    color: colors.surface,
    fontVariant: ['tabular-nums'],
  },
  spent: { gap: space.sm },
  noteRow: { flexDirection: 'row', alignItems: 'center' },
  note: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.inkTrack,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: 4, backgroundColor: colors.inkBar },
});
