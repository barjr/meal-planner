import { GOALS } from '@meal-planner/core';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  describeTargets,
  EMPTY_OVERRIDES,
  GOAL_HINTS,
  GOAL_LABELS,
  mismatchNote,
  previewTargets,
  TARGET_FIELDS,
  type GoalDraft,
} from '../state/goals';
import { colors, fonts, radius, space, text } from '../theme';
import { Chip } from './Chip';

/**
 * One person's goal: calories only, or maintain, cut or bulk. A goal shows the daily
 * targets it works out to, an optional body weight, and fields to set numbers by hand.
 */
export function GoalPicker({
  who,
  calories,
  draft,
  onChange,
}: {
  /** The person's name, or "Person 2", for labels. */
  who: string;
  /** Maintenance calories as typed. */
  calories: string;
  draft: GoalDraft;
  onChange(next: GoalDraft): void;
}) {
  const hasOverrides = Object.values(draft.overrides).some((v) => v.trim());
  // Numbers set by hand always show, so they can't hide behind a closed panel.
  const [open, setOpen] = useState(false);
  const editing = open || hasOverrides;
  const targets = previewTargets(calories, draft);
  const mismatch = targets && mismatchNote(targets);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Goal</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={`${who}'s goal`}
        style={styles.chips}
      >
        <Chip
          role="radio"
          label="Calories only"
          selected={draft.goal === null}
          onPress={() => onChange({ ...draft, goal: null })}
        />
        {GOALS.map((g) => (
          <Chip
            key={g}
            role="radio"
            label={GOAL_LABELS[g]}
            selected={draft.goal === g}
            onPress={() => onChange({ ...draft, goal: g })}
          />
        ))}
      </View>

      {draft.goal && (
        <>
          <Text style={text.muted}>{GOAL_HINTS[draft.goal]}</Text>
          <View style={styles.row}>
            <TextInput
              accessibilityLabel={`${who}'s body weight in pounds (optional)`}
              placeholder="Body weight (optional)"
              keyboardType="number-pad"
              value={draft.weight}
              onChangeText={(weight) => onChange({ ...draft, weight })}
              style={[styles.input, { flex: 1 }]}
            />
            <Text style={text.muted}>lb</Text>
          </View>
          {targets && (
            <View
              accessible
              style={styles.targets}
              accessibilityLabel={`${who}'s daily targets: ${describeTargets(targets)}`}
            >
              <Text style={styles.targetsLabel}>Daily targets</Text>
              <Text testID="goal-targets" style={styles.targetsText}>
                {describeTargets(targets)}
              </Text>
              {mismatch && <Text style={styles.mismatch}>{mismatch}</Text>}
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: editing }}
            accessibilityLabel={
              editing ? `Use suggested targets for ${who}` : `Edit ${who}'s numbers`
            }
            onPress={() => {
              if (editing) onChange({ ...draft, overrides: EMPTY_OVERRIDES });
              setOpen(!editing);
            }}
            hitSlop={8}
            style={styles.link}
          >
            <Text style={styles.linkText}>
              {editing ? 'Use suggested targets' : 'Edit numbers'}
            </Text>
          </Pressable>
          {editing && (
            <View style={styles.grid}>
              {TARGET_FIELDS.map(([field, label, unit]) => (
                <View key={field} style={styles.field}>
                  <Text style={styles.fieldLabel}>
                    {label} ({unit})
                  </Text>
                  <TextInput
                    accessibilityLabel={`${who}'s daily ${label.toLowerCase()} target`}
                    keyboardType="number-pad"
                    placeholder={targets ? String(targets[field]) : ''}
                    value={draft.overrides[field]}
                    onChangeText={(v) =>
                      onChange({ ...draft, overrides: { ...draft.overrides, [field]: v } })
                    }
                    style={styles.input}
                  />
                </View>
              ))}
            </View>
          )}
          <Text style={styles.disclaimer}>
            General guidelines for planning meals, not medical advice.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm, marginTop: space.xs },
  label: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: {
    flexBasis: 0,
    minWidth: 0,
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontFamily: fonts.regular,
    fontSize: 16,
    backgroundColor: colors.background,
    color: colors.text,
  },
  targets: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    padding: space.md,
    gap: 2,
  },
  targetsLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.primaryPressed },
  targetsText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  link: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  linkText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  field: { flexBasis: '47%', flexGrow: 1, gap: 4 },
  fieldLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  mismatch: { fontFamily: fonts.medium, fontSize: 12, color: colors.warning },
  disclaimer: { fontFamily: fonts.regular, fontSize: 12, color: colors.subtle },
});
