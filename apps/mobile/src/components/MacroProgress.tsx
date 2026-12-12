import { StyleSheet, Text, View } from 'react-native';
import type { Plan } from '../api/types';
import { colors, fonts, space } from '../theme';

type PlanMember = Plan['members'][number];

const ROWS = [
  ['proteinG', 'Protein'],
  ['carbsG', 'Carbs'],
  ['fatG', 'Fat'],
] as const;

/** Share of target, as a whole percent, for a planned and target amount. */
export function shareOf(planned: number, target: number): number {
  return target > 0 ? Math.round((planned / target) * 100) : 0;
}

/**
 * How close a person's week comes to their macro targets: grams a day and the share of
 * the target for protein, carbs and fat, each with a bar. Nothing for people without a
 * goal, or for plans saved before goals existed.
 */
export function MacroProgress({ member }: { member: PlanMember }) {
  const planned = member.plannedMacros;
  const target = member.targetMacros;
  if (!planned || !target) return null;
  return (
    <View style={styles.wrap} accessibilityLabel={`${member.name}'s macros`}>
      {ROWS.map(([key, label]) => {
        const pct = shareOf(planned[key], target[key]);
        const perDay = Math.round(planned[key] / 7);
        return (
          <View key={key} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <View
              style={styles.track}
              accessibilityRole="progressbar"
              accessibilityLabel={`${member.name}'s ${label.toLowerCase()}: ${perDay} g a day, ${pct}% of target`}
              accessibilityValue={{ min: 0, max: 100, now: Math.min(100, pct) }}
            >
              <View
                style={[
                  styles.fill,
                  { width: `${Math.min(100, pct)}%` },
                  (pct < 85 || pct > 115) && { backgroundColor: colors.warning },
                ]}
              />
            </View>
            <Text style={styles.value}>
              {perDay} g/day · {pct}%
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, marginTop: space.xs, marginBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { width: 56, fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  track: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.primary },
  value: {
    minWidth: 92,
    textAlign: 'right',
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
});
