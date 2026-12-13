import { DIET_TAGS, type DietTag } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Member, Store } from '../api/types';
import { Chip } from '../components/Chip';
import { GoalPicker } from '../components/GoalPicker';
import { StoreOption } from '../components/StoreOption';
import { Banner, Button, Card } from '../components/ui';
import { useApp, type Profile } from '../state/AppState';
import { draftFromGoal, goalErrors, goalFromDraft, type GoalDraft } from '../state/goals';
import { colors, fonts, radius, space, text } from '../theme';

export const DIET_LABELS: Record<DietTag, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  'gluten-free': 'Gluten-free',
  'dairy-free': 'Dairy-free',
  'nut-free': 'Nut-free',
  'pork-free': 'No pork',
  'shellfish-free': 'No shellfish',
};

/** Pantry staples the household may already own; owned ones aren't bought. */
export const STAPLES: Array<[id: string, label: string]> = [
  ['salt', 'Salt'],
  ['black-pepper', 'Black pepper'],
  ['olive-oil', 'Olive oil'],
  ['garlic-powder', 'Garlic powder'],
  ['cumin', 'Cumin'],
  ['chili-powder', 'Chili powder'],
  ['paprika', 'Paprika'],
  ['italian-seasoning', 'Italian seasoning'],
  ['cinnamon', 'Cinnamon'],
  ['curry-powder', 'Curry powder'],
  ['baking-powder', 'Baking powder'],
  ['soy-sauce', 'Soy sauce'],
];

interface MemberDraft {
  name: string;
  calories: string;
  restrictions: DietTag[];
  /** Optional in drafts made elsewhere (onboarding); missing means calories only. */
  goal?: GoalDraft;
  /** Stable React key, so a row keeps its own state when someone above it is removed. */
  key?: number;
}

let nextKey = 0;

export interface FieldErrors {
  budget: string | null;
  /** "Add at least one person." when the household is empty. */
  household: string | null;
  /** Each person's problems, in the order of the form. */
  members: string[][];
  store: string | null;
}

/** What's wrong with the form, by field, so each message can sit next to its field. */
export function fieldErrors(
  budget: string,
  members: MemberDraft[],
  store: Store | null,
): FieldErrors {
  const dollars = Number(budget);
  return {
    budget:
      !budget.trim() || !Number.isFinite(dollars) || dollars < 1
        ? 'Enter a weekly budget of at least $1.'
        : null,
    household: members.length === 0 ? 'Add at least one person.' : null,
    members: members.map((m, i) => {
      const errors: string[] = [];
      const who = m.name.trim() || `Person ${i + 1}`;
      if (!m.name.trim()) errors.push(`Person ${i + 1} needs a name.`);
      const cal = Number(m.calories);
      if (!Number.isInteger(cal) || cal < 500 || cal > 6000)
        errors.push(`${who}'s daily calories must be 500 to 6,000.`);
      if (
        m.name.trim() &&
        members.findIndex((o) => o.name.trim().toLowerCase() === m.name.trim().toLowerCase()) < i
      )
        errors.push(`Two people are named ${m.name.trim()}. Give each person their own name.`);
      if (m.goal) errors.push(...goalErrors(m.goal, who));
      return errors;
    }),
    store: store ? null : 'Choose your Kroger store.',
  };
}

/** Every problem with the form, in the order of its fields. Empty when it can be saved. */
export function validate(budget: string, members: MemberDraft[], store: Store | null): string[] {
  const f = fieldErrors(budget, members, store);
  return [f.budget, f.household, ...f.members.flat(), f.store].filter(
    (e): e is string => e !== null,
  );
}

/** A problem shown right under its field once the person has tried to save. */
function FieldError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return <Text style={text.danger}>{message}</Text>;
}

export function SetupScreen() {
  const { state } = useApp();
  // The form copies the profile when it mounts, so start it afresh whenever the profile
  // changes elsewhere (for example after rerunning setup).
  return <SetupForm key={JSON.stringify(state.profile)} />;
}

function SetupForm() {
  const router = useRouter();
  const { state, api, saveProfile, startOnboarding } = useApp();
  const { profile } = state;

  const [budget, setBudget] = useState(String(profile.budgetCents / 100));
  const [members, setMembers] = useState<MemberDraft[]>(
    profile.members.map((m) => ({
      name: m.name,
      calories: String(m.dailyCalories),
      restrictions: [...m.restrictions],
      goal: draftFromGoal(m.goal),
      key: nextKey++,
    })),
  );
  const [zip, setZip] = useState(profile.zip);
  const [stores, setStores] = useState<Store[]>(profile.store ? [profile.store] : []);
  const [store, setStore] = useState<Store | null>(profile.store);
  const [owned, setOwned] = useState<string[]>(profile.ownedStaples);
  const [searching, setSearching] = useState(false);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const errors = validate(budget, members, store);
  const fields = fieldErrors(budget, members, store);
  const shown = (message: string | null) => (showErrors ? message : null);
  const update = (i: number, patch: Partial<MemberDraft>) =>
    setMembers((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const toggle = <T,>(list: T[], item: T) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  async function findStores() {
    if (!/^\d{5}$/.test(zip)) {
      setStoreError('Enter a 5-digit ZIP code.');
      return;
    }
    setSearching(true);
    setStoreError(null);
    try {
      const found = await api.findStores(zip);
      setStores(found);
      if (found.length === 0) setStoreError('No Kroger-family stores found near that ZIP.');
    } catch (err) {
      setStoreError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  function save() {
    if (errors.length) {
      setShowErrors(true);
      return;
    }
    const next: Profile = {
      budgetCents: Math.round(Number(budget) * 100),
      members: members.map<Member>((m) => {
        const goal = m.goal && goalFromDraft(m.goal);
        return {
          name: m.name.trim(),
          dailyCalories: Number(m.calories),
          restrictions: m.restrictions,
          ...(goal ? { goal } : {}),
        };
      }),
      zip,
      store,
      ownedStaples: owned,
    };
    saveProfile(next);
    // Switch to the week tab rather than stacking a new screen.
    router.navigate('/week');
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
    >
      <Card>
        <Text style={text.overline}>Weekly grocery budget</Text>
        <View style={styles.budgetRow}>
          <Text style={styles.prefix}>$</Text>
          <TextInput
            accessibilityLabel="Weekly budget in dollars"
            keyboardType="decimal-pad"
            value={budget}
            onChangeText={setBudget}
            style={styles.budgetInput}
          />
        </View>
        <FieldError message={shown(fields.budget)} />
      </Card>

      <Card>
        <Text style={text.overline}>Who's eating</Text>
        <Text style={text.muted}>Meals are shared, so they'll suit everyone's diet.</Text>
        {members.map((m, i) => (
          <View key={m.key ?? i} style={[styles.member, i === 0 && { borderTopWidth: 0 }]}>
            <View style={styles.row}>
              <TextInput
                accessibilityLabel={`Person ${i + 1} name`}
                placeholder="Name"
                value={m.name}
                onChangeText={(name) => update(i, { name })}
                style={[styles.input, { flex: 2 }]}
              />
              <TextInput
                accessibilityLabel={`Person ${i + 1} ${m.goal?.goal ? 'maintenance' : 'daily'} calories`}
                keyboardType="number-pad"
                value={m.calories}
                onChangeText={(calories) => update(i, { calories })}
                style={[styles.input, { flex: 1 }]}
              />
              <Text style={text.muted}>{m.goal?.goal ? 'maintenance cal/day' : 'cal/day'}</Text>
            </View>
            {showErrors &&
              fields.members[i]?.map((message) => <FieldError key={message} message={message} />)}
            <View style={styles.chips}>
              {DIET_TAGS.map((tag) => (
                <Chip
                  key={tag}
                  label={DIET_LABELS[tag]}
                  selected={m.restrictions.includes(tag)}
                  onPress={() => update(i, { restrictions: toggle(m.restrictions, tag) })}
                />
              ))}
            </View>
            <GoalPicker
              who={m.name.trim() || `Person ${i + 1}`}
              calories={m.calories}
              draft={m.goal ?? draftFromGoal(undefined)}
              onChange={(goal) => update(i, { goal })}
            />
            {members.length > 1 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${m.name.trim() || `person ${i + 1}`}`}
                onPress={() => setMembers((ms) => ms.filter((_, j) => j !== i))}
                hitSlop={8}
                style={styles.remove}
              >
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            )}
          </View>
        ))}
        <Button
          variant="secondary"
          label="Add person"
          onPress={() =>
            setMembers((ms) => [
              ...ms,
              {
                name: '',
                calories: '2000',
                restrictions: [],
                goal: draftFromGoal(undefined),
                key: nextKey++,
              },
            ])
          }
        />
      </Card>

      <Card>
        <Text style={text.overline}>Your Kroger store</Text>
        <View style={styles.row}>
          <TextInput
            accessibilityLabel="ZIP code"
            placeholder="ZIP code"
            keyboardType="number-pad"
            maxLength={5}
            value={zip}
            onChangeText={setZip}
            style={[styles.input, { flex: 1 }]}
          />
          <Button label="Find stores" variant="secondary" onPress={findStores} busy={searching} />
        </View>
        {storeError && <Text style={text.danger}>{storeError}</Text>}
        {stores.length > 0 && (
          <View accessibilityRole="radiogroup" style={{ marginTop: space.xs }}>
            {stores.map((s, i) => (
              <StoreOption
                key={s.locationId}
                store={s}
                first={i === 0}
                selected={store?.locationId === s.locationId}
                onPress={() => setStore(s)}
              />
            ))}
          </View>
        )}
        <FieldError message={shown(fields.store)} />
      </Card>

      <Card>
        <Text style={text.overline}>Already in your pantry</Text>
        <Text style={text.muted}>We won't add these to your shopping list or budget.</Text>
        <View style={styles.chips}>
          {STAPLES.map(([id, label]) => (
            <Chip
              key={id}
              label={label}
              selected={owned.includes(id)}
              onPress={() => setOwned((o) => toggle(o, id))}
            />
          ))}
        </View>
      </Card>

      {showErrors && errors.length > 0 && (
        <Banner tone="danger">
          {errors.length === 1 ? errors[0] : `${errors.length} things to fix: ${errors.join(' ')}`}
        </Banner>
      )}
      <Button label="Save and plan my week" onPress={save} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Run setup again"
        onPress={() => {
          startOnboarding(1);
          router.push('/onboarding');
        }}
        style={styles.quietLink}
      >
        <Text style={styles.quietLinkText}>Run setup again</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: space.xxl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  budgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderBottomWidth: 2,
    borderColor: colors.text,
    paddingBottom: space.xs,
  },
  prefix: { fontFamily: fonts.display, fontSize: 30, color: colors.muted },
  budgetInput: {
    flex: 1,
    fontFamily: fonts.display,
    fontSize: 30,
    color: colors.text,
    paddingVertical: space.xs,
  },
  input: {
    // A zero basis with minWidth 0 lets inputs share a row without overflowing it.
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
  member: {
    gap: space.sm,
    paddingVertical: space.md,
    borderTopWidth: 1,
    borderColor: colors.surfaceMuted,
  },
  remove: { alignSelf: 'flex-start', paddingVertical: space.xs },
  removeText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.danger },
  quietLink: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  quietLinkText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
});
