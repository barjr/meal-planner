import { DIET_TAGS, type DietTag } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Member, Store } from '../api/types';
import { Chip } from '../components/Chip';
import { Banner, Button, Card } from '../components/ui';
import { useApp, type Profile } from '../state/AppState';
import { colors, space, text } from '../theme';

const DIET_LABELS: Record<DietTag, string> = {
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
}

export function validate(budget: string, members: MemberDraft[], store: Store | null): string[] {
  const errors: string[] = [];
  const dollars = Number(budget);
  if (!budget.trim() || !Number.isFinite(dollars) || dollars < 1)
    errors.push('Enter a weekly budget of at least $1.');
  if (members.length === 0) errors.push('Add at least one person.');
  members.forEach((m, i) => {
    const who = m.name.trim() || `Person ${i + 1}`;
    if (!m.name.trim()) errors.push(`Person ${i + 1} needs a name.`);
    const cal = Number(m.calories);
    if (!Number.isInteger(cal) || cal < 500 || cal > 6000)
      errors.push(`${who}'s daily calories must be 500 to 6,000.`);
  });
  if (!store) errors.push('Choose your Kroger store.');
  return errors;
}

export function SetupScreen() {
  const router = useRouter();
  const { state, api, saveProfile } = useApp();
  const { profile } = state;

  const [budget, setBudget] = useState(String(profile.budgetCents / 100));
  const [members, setMembers] = useState<MemberDraft[]>(
    profile.members.map((m) => ({
      name: m.name,
      calories: String(m.dailyCalories),
      restrictions: [...m.restrictions],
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
      members: members.map<Member>((m) => ({
        name: m.name.trim(),
        dailyCalories: Number(m.calories),
        restrictions: m.restrictions,
      })),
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
        <Text style={text.heading}>Weekly grocery budget</Text>
        <View style={styles.row}>
          <Text style={styles.prefix}>$</Text>
          <TextInput
            accessibilityLabel="Weekly budget in dollars"
            keyboardType="decimal-pad"
            value={budget}
            onChangeText={setBudget}
            style={[styles.input, { flex: 1 }]}
          />
        </View>
      </Card>

      <Card>
        <Text style={text.heading}>Who's eating</Text>
        <Text style={text.muted}>Meals are shared, so they'll suit everyone's diet.</Text>
        {members.map((m, i) => (
          <View key={i} style={styles.member}>
            <View style={styles.row}>
              <TextInput
                accessibilityLabel={`Person ${i + 1} name`}
                placeholder="Name"
                value={m.name}
                onChangeText={(name) => update(i, { name })}
                style={[styles.input, { flex: 2 }]}
              />
              <TextInput
                accessibilityLabel={`Person ${i + 1} daily calories`}
                keyboardType="number-pad"
                value={m.calories}
                onChangeText={(calories) => update(i, { calories })}
                style={[styles.input, { flex: 1 }]}
              />
              <Text style={text.muted}>cal/day</Text>
            </View>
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
            {members.length > 1 && (
              <Button
                variant="secondary"
                label={`Remove ${m.name.trim() || `person ${i + 1}`}`}
                onPress={() => setMembers((ms) => ms.filter((_, j) => j !== i))}
              />
            )}
          </View>
        ))}
        <Button
          variant="secondary"
          label="Add person"
          onPress={() =>
            setMembers((ms) => [...ms, { name: '', calories: '2000', restrictions: [] }])
          }
        />
      </Card>

      <Card>
        <Text style={text.heading}>Your Kroger store</Text>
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
        {stores.map((s) => (
          <Chip
            key={s.locationId}
            label={`${s.name} · ${s.address.line1}, ${s.address.city}`}
            selected={store?.locationId === s.locationId}
            onPress={() => setStore(s)}
          />
        ))}
      </Card>

      <Card>
        <Text style={text.heading}>Already in your pantry</Text>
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

      {showErrors && errors.length > 0 && <Banner tone="danger">{errors.join('\n')}</Banner>}
      <Button label="Save and plan my week" onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg, paddingBottom: space.xl * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  prefix: { fontSize: 18, color: colors.muted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: 16,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  member: {
    gap: space.sm,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
});
