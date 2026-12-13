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
 * How close a person's week comes to their macro targets: grams a day against the daily
 * targets from their goal (the same numbers as on the household screen), with a bar for
 * protein, carbs and fat. Nothing for people without a goal, or for plans saved before
 * goals existed.
 *
 * Plans cover about 90% of each day's targets, leaving room for drinks and extras, so a
 * well-planned week reads about 90%. Bars turn amber more than 15% from that aim.
 */
export function MacroProgress({ member }: { member: PlanMember }) {
  const planned = member.plannedMacros;
  const daily = member.dailyTargets;
  const weekly = member.targetMacros;
  if (!planned || !daily || !weekly) return null;
  return (
    <View style={styles.wrap}>
      {ROWS.map(([key, label]) => {
        const perDay = Math.round(planned[key] / 7);
        const pct = shareOf(perDay, daily[key]);
        const aim = shareOf(planned[key], weekly[key]);
        const off = aim < 85 || aim > 115;
        return (
          <View key={key} style={styles.row}>
            <Text style={styles.label}>{label}</Text>
            <View
              style={styles.track}
              accessibilityRole="progressbar"
              accessibilityLabel={`${member.name}'s ${label.toLowerCase()}: ${perDay} of ${daily[key]} g a day`}
              accessibilityValue={{ min: 0, max: 100, now: Math.min(100, pct) }}
            >
              <View
                testID={`macro-fill-${key}`}
                style={[
                  styles.fill,
                  { width: `${Math.min(100, pct)}%` },
                  off && { backgroundColor: colors.warning },
                ]}
              />
            </View>
            <Text style={styles.value}>
              {perDay} of {daily[key]} g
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
    minWidth: 96,
    textAlign: 'right',
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
});
