import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Meal } from '../api/types';
import { Chip } from '../components/Chip';
import { Badge, Banner, Button, Card, EmptyState } from '../components/ui';
import { useApp } from '../state/AppState';
import {
  dayKey,
  entriesFor,
  targetsFor,
  totalsFor,
  useFoodLog,
  useToday,
  type Nutrition,
} from '../state/foodLog';
import { colors, fonts, radius, space, text } from '../theme';
import { todayIndex } from './WeekScreen';

const MEAL_LABELS: Record<Meal['meal'], string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};

const MACROS = [
  ['proteinG', 'Protein'],
  ['carbsG', 'Carbs'],
  ['fatG', 'Fat'],
] as const;

/** "Saturday, Dec 12" */
export function dayTitle(date: Date): string {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

/**
 * An amount from a quick-add field: blank is 0, "7.5" and "7,5" are 7.5. Null when it
 * isn't a plain non-negative number.
 */
export function parseAmount(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (!t) return 0;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** What's wrong with a quick-add entry, or an empty list when it can be logged. */
export function quickAddErrors(f: {
  name: string;
  calories: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
}): string[] {
  const errors: string[] = [];
  if (!f.name.trim()) errors.push('Name what you ate.');
  const cal = parseAmount(f.calories);
  if (!f.calories.trim() || cal === null || cal > 5000)
    errors.push('Enter calories from 0 to 5,000.');
  for (const [key, label] of MACROS) {
    const g = parseAmount(f[key]);
    if (g === null || g > 1000) errors.push(`${label} must be 0 to 1,000 g, or left blank.`);
  }
  return errors;
}

const round = (n: number) => Math.round(n).toLocaleString('en-US');

/** A labelled bar of eaten against a target; just the amount when there's no target. */
function IntakeRow({
  label,
  eaten,
  target,
  unit,
  who,
}: {
  label: string;
  eaten: number;
  target?: number;
  unit: string;
  who: string;
}) {
  const pct = target ? Math.round((eaten / target) * 100) : 0;
  const over = target && pct > 110 ? eaten - target : 0;
  return (
    <View style={styles.intakeRow}>
      <Text style={styles.intakeLabel}>{label}</Text>
      {target ? (
        <View
          style={styles.track}
          accessibilityRole="progressbar"
          accessibilityLabel={`${who}'s ${label.toLowerCase()} today: ${round(eaten)} of ${round(target)} ${unit}`}
          accessibilityValue={{ min: 0, max: 100, now: Math.min(100, pct) }}
        >
          <View
            style={[
              styles.fill,
              { width: `${Math.min(100, pct)}%` },
              pct > 110 && { backgroundColor: colors.warning },
            ]}
          />
        </View>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <Text style={styles.intakeValue}>
        {round(eaten)}
        {target ? ` of ${round(target)}` : ''} {unit}
        {over ? ` · ${round(over)} over` : ''}
      </Text>
    </View>
  );
}

/**
 * What each person ate today against their targets: log a planned meal in one tap,
 * quick-add anything else, and remove mistakes. Kept on the phone.
 */
export function TodayScreen() {
  const { state, api } = useApp();
  const { entries, add, remove } = useFoodLog();
  const members = state.profile.members;
  // Tracked by name, so removing someone else doesn't move the selection.
  const [whoName, setWhoName] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', calories: '', proteinG: '', carbsG: '', fatG: '' });
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A double tap shouldn't log a meal twice: ignore repeats of one meal for a moment.
  const lastLog = useRef<{ key: string; at: number } | null>(null);

  const now = useToday();
  const date = dayKey(now);
  const member = members.find((m) => m.name === whoName) ?? members[0];
  if (!member) {
    return (
      <EmptyState
        title="No one to log for yet"
        body="Add someone on the Household tab to start a log."
      />
    );
  }

  const targets = targetsFor(member);
  const eaten = totalsFor(entries, date, member.name);
  const logged = entriesFor(entries, date, member.name);
  const plan = state.plan?.plan;
  const day = todayIndex(now);
  const snacksPerDay = plan?.members.find((m) => m.name === member.name)?.snacksPerDay ?? 1;
  const todaysMeals = (plan?.meals ?? []).filter(
    (m) => m.day === day && !(m.meal === 'snack' && snacksPerDay === 0),
  );
  const errors = quickAddErrors(form);

  async function logMeal(meal: Meal) {
    const key = `${member!.name}:${meal.meal}:${meal.recipeId}`;
    const t = Date.now();
    if (lastLog.current?.key === key && t - lastLog.current.at < 1000) return;
    lastLog.current = { key, at: t };
    const servings = meal.meal === 'snack' ? snacksPerDay : 1;
    setError(null);
    let nutrition: Nutrition | undefined = meal.nutritionPerServing;
    if (!nutrition) {
      // Plans saved by older versions carry calories only: fetch the recipe's macros.
      setBusy(meal.recipeId + meal.meal);
      try {
        nutrition = (await api.getRecipe(meal.recipeId)).nutrition;
      } catch (err) {
        setError(`Couldn't log ${meal.name}: ${(err as Error).message}`);
        return;
      } finally {
        setBusy(null);
      }
    }
    add({
      // The day it's logged, not the day the screen last drew.
      date: dayKey(new Date()),
      member: member!.name,
      name: meal.name,
      servings,
      nutrition,
      recipeId: meal.recipeId,
      meal: meal.meal,
    });
  }

  function quickAdd() {
    if (errors.length) {
      setShowErrors(true);
      return;
    }
    add({
      date: dayKey(new Date()),
      member: member!.name,
      name: form.name.trim(),
      servings: 1,
      nutrition: {
        calories: parseAmount(form.calories)!,
        proteinG: parseAmount(form.proteinG)!,
        carbsG: parseAmount(form.carbsG)!,
        fatG: parseAmount(form.fatG)!,
      },
    });
    setForm({ name: '', calories: '', proteinG: '', carbsG: '', fatG: '' });
    setShowErrors(false);
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={text.overline}>{dayTitle(now)}</Text>
      {members.length > 1 && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Whose log" style={styles.chips}>
          {members.map((m) => (
            <Chip
              key={m.name}
              role="radio"
              label={m.name}
              selected={m === member}
              onPress={() => {
                setWhoName(m.name);
                setError(null);
              }}
            />
          ))}
        </View>
      )}

      <Card>
        <Text style={text.heading}>{member.name} today</Text>
        <IntakeRow
          who={member.name}
          label="Calories"
          eaten={eaten.calories}
          target={targets.calories}
          unit="cal"
        />
        {MACROS.map(([key, label]) => (
          <IntakeRow
            key={key}
            who={member.name}
            label={label}
            eaten={eaten[key]}
            target={'proteinG' in targets ? targets[key] : undefined}
            unit="g"
          />
        ))}
        {!member.goal && (
          <Text style={text.muted}>
            Pick a goal on the Household tab to get protein, carbs and fat targets.
          </Text>
        )}
      </Card>

      {error && <Banner tone="danger">{error}</Banner>}

      {todaysMeals.length > 0 && (
        <Card>
          <Text style={text.overline}>From today's plan</Text>
          {todaysMeals.map((meal) => {
            const servings = meal.meal === 'snack' ? snacksPerDay : 1;
            const already = logged.some(
              (e) => e.recipeId === meal.recipeId && e.meal === meal.meal,
            );
            return (
              <View key={meal.meal} style={styles.mealRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.mealType}>{MEAL_LABELS[meal.meal]}</Text>
                  <Text style={styles.mealName}>{meal.name}</Text>
                  <Text style={text.muted}>
                    {servings} serving{servings === 1 ? '' : 's'} ·{' '}
                    {round(meal.caloriesPerServing * servings)} cal
                  </Text>
                </View>
                {already && <Badge label="Logged" tone="primary" />}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${already ? 'Log another' : 'Log'} ${meal.name} for ${member.name}`}
                  accessibilityState={{ busy: busy === meal.recipeId + meal.meal }}
                  disabled={busy !== null}
                  onPress={() => void logMeal(meal)}
                  style={({ pressed }) => [styles.logButton, pressed && { opacity: 0.7 }]}
                >
                  <Text style={styles.logButtonText}>{already ? 'Log again' : 'I ate this'}</Text>
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}

      <Card>
        <Text style={text.overline}>Add something else</Text>
        <TextInput
          accessibilityLabel="What you ate"
          placeholder="What you ate"
          value={form.name}
          onChangeText={(name) => setForm({ ...form, name })}
          style={styles.input}
        />
        <View style={styles.grid}>
          {(
            [
              ['calories', 'Calories', 'cal'],
              ...MACROS.map(([k, l]) => [k, l, 'g'] as const),
            ] as const
          ).map(([key, label, unit]) => (
            <View key={key} style={styles.field}>
              <Text style={styles.fieldLabel}>
                {label} ({unit})
              </Text>
              <TextInput
                accessibilityLabel={`${label} eaten`}
                keyboardType="decimal-pad"
                placeholder={key === 'calories' ? '' : '0'}
                value={form[key]}
                onChangeText={(v) => setForm({ ...form, [key]: v })}
                style={styles.input}
              />
            </View>
          ))}
        </View>
        {showErrors &&
          errors.map((e) => (
            <Text key={e} style={text.danger}>
              {e}
            </Text>
          ))}
        <Button label={`Add to ${member.name}'s day`} variant="secondary" onPress={quickAdd} />
      </Card>

      <Card>
        <Text style={text.overline}>Eaten today</Text>
        {logged.length === 0 ? (
          <Text style={text.muted}>Nothing logged yet.</Text>
        ) : (
          logged.map((e) => (
            <View key={e.id} style={styles.mealRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.mealName}>{e.name}</Text>
                <Text style={text.muted}>
                  {round(e.nutrition.calories * e.servings)} cal ·{' '}
                  {round(e.nutrition.proteinG * e.servings)} g protein
                  {e.servings > 1 ? ` · ${e.servings} servings` : ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${e.name}, logged ${new Date(e.loggedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`}
                onPress={() => remove(e.id)}
                hitSlop={8}
                style={styles.removeButton}
              >
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: space.xxl * 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  intakeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  intakeLabel: { width: 64, fontFamily: fonts.medium, fontSize: 13, color: colors.muted },
  intakeValue: {
    minWidth: 112,
    textAlign: 'right',
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  track: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: 4, backgroundColor: colors.primary },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  mealType: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  mealName: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  logButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  logButtonText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryPressed },
  removeButton: { minHeight: 44, justifyContent: 'center' },
  removeText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.danger },
  input: {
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
    marginTop: space.sm,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  field: { flexBasis: '47%', flexGrow: 1 },
  fieldLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted, marginTop: space.sm },
});
