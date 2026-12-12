import { MEAL_TYPES, type MealType } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { RecipePreview } from '../api/types';
import { Chip } from '../components/Chip';
import { Badge, Banner, Button, Card } from '../components/ui';
import { useApp } from '../state/AppState';
import { colors, fonts, radius, space, text } from '../theme';

const label = (m: string) => m.charAt(0).toUpperCase() + m.slice(1);

/** Non-empty lines of a text box. */
export const linesOf = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** A whole number in range, or null. */
function wholeNumber(s: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(s.trim())) return null;
  const n = Number(s.trim());
  return n >= min && n <= max ? n : null;
}

/**
 * Add a recipe by hand, or paste one link to fill the form from the page's recipe
 * data. Each ingredient is matched to a product at the user's Kroger store, and
 * calories are estimated from the ingredients unless the user enters them. Imported
 * recipes keep a link back to the original page for the steps.
 */
export function AddRecipeScreen() {
  const router = useRouter();
  const { api, state } = useApp();
  const store = state.profile.store;

  const [url, setUrl] = useState('');
  const [link, setLink] = useState<{ url: string; siteName: string } | null>(null);
  const [name, setName] = useState('');
  const [mealType, setMealType] = useState<MealType>('dinner');
  const [servings, setServings] = useState('4');
  const [prepMinutes, setPrepMinutes] = useState('');
  const [ingredients, setIngredients] = useState('');
  const [steps, setSteps] = useState('');
  const [calories, setCalories] = useState('');
  const [preview, setPreview] = useState<RecipePreview | null>(null);
  const [busy, setBusy] = useState<'import' | 'preview' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const servingCount = wholeNumber(servings, 1, 40);
  const lines = linesOf(ingredients);
  const enteredCalories = calories.trim() ? wholeNumber(calories, 1, 3000) : null;
  const caloriesInvalid = calories.trim() !== '' && enteredCalories === null;
  const ready = !!store && name.trim() !== '' && servingCount !== null && lines.length > 0;

  async function run<T>(kind: 'import' | 'preview' | 'save', fn: () => Promise<T>) {
    Keyboard.dismiss();
    setBusy(kind);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      setError((err as Error).message);
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  const importLink = () =>
    run('import', async () => {
      const draft = await api.importRecipe(url.trim());
      setName(draft.name);
      if (draft.servings) setServings(String(draft.servings));
      if (draft.totalMinutes !== null) setPrepMinutes(String(Math.min(draft.totalMinutes, 1440)));
      setIngredients(draft.ingredients.join('\n'));
      setLink({ url: draft.sourceUrl, siteName: draft.siteName });
      setPreview(null);
    });

  const check = () =>
    run('preview', async () => {
      setPreview(
        await api.previewRecipe({
          locationId: store!.locationId,
          servings: servingCount!,
          ingredients: lines,
        }),
      );
    });

  const save = () =>
    run('save', async () => {
      const recipe = await api.createRecipe({
        locationId: store!.locationId,
        name: name.trim(),
        mealType,
        servings: servingCount!,
        prepMinutes: wholeNumber(prepMinutes, 0, 1440) ?? 0,
        ingredients: lines,
        steps: link ? [] : linesOf(steps),
        link,
        ...(enteredCalories !== null ? { nutrition: { calories: enteredCalories } } : {}),
      });
      router.replace(`/recipe/${recipe.id}`);
    });

  // Any change to what's being matched makes the last check out of date.
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPreview(null);
    };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.page}
    >
      {!store && (
        <Banner>Choose your Kroger store in Household first, so ingredients can be priced.</Banner>
      )}

      <Card>
        <Text style={text.heading}>Import from a link</Text>
        <Text style={text.muted}>
          Paste a link to one recipe. We keep its name and ingredients and link back to the original
          page for the steps.
        </Text>
        <TextInput
          accessibilityLabel="Recipe link"
          placeholder="https://…"
          placeholderTextColor={colors.subtle}
          value={url}
          onChangeText={setUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={styles.input}
        />
        <Button
          label="Import"
          variant="secondary"
          busy={busy === 'import'}
          disabled={!/^https?:\/\/\S+/i.test(url.trim()) || busy !== null}
          onPress={importLink}
        />
        {link && (
          <Text style={styles.linked}>
            Imported from {link.siteName}. The recipe will link to their page for the steps.
          </Text>
        )}
      </Card>

      <View style={styles.field}>
        <Text style={styles.label}>Name</Text>
        <TextInput
          accessibilityLabel="Recipe name"
          value={name}
          onChangeText={setName}
          maxLength={120}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Meal</Text>
        <View style={styles.chips}>
          {MEAL_TYPES.map((m) => (
            <Chip
              key={m}
              role="radio"
              label={label(m)}
              selected={mealType === m}
              onPress={() => setMealType(m)}
            />
          ))}
        </View>
      </View>

      <View style={styles.row}>
        <View style={[styles.field, { flex: 1 }]}>
          <Text style={styles.label}>Servings</Text>
          <TextInput
            accessibilityLabel="Servings"
            value={servings}
            onChangeText={edit(setServings)}
            keyboardType="number-pad"
            style={styles.input}
          />
        </View>
        <View style={[styles.field, { flex: 1 }]}>
          <Text style={styles.label}>Minutes</Text>
          <TextInput
            accessibilityLabel="Minutes to make"
            value={prepMinutes}
            onChangeText={setPrepMinutes}
            keyboardType="number-pad"
            style={styles.input}
          />
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Ingredients, one per line</Text>
        <TextInput
          accessibilityLabel="Ingredients"
          placeholder={'2 cups rice\n1 lb chicken thighs\n1 onion'}
          placeholderTextColor={colors.subtle}
          value={ingredients}
          onChangeText={edit(setIngredients)}
          multiline
          style={[styles.input, styles.multiline]}
        />
      </View>

      {!link && (
        <View style={styles.field}>
          <Text style={styles.label}>Steps, one per line (optional)</Text>
          <TextInput
            accessibilityLabel="Steps"
            value={steps}
            onChangeText={setSteps}
            multiline
            style={[styles.input, styles.multiline]}
          />
        </View>
      )}

      <View style={styles.field}>
        <Text style={styles.label}>Calories per serving (optional)</Text>
        <TextInput
          accessibilityLabel="Calories per serving"
          placeholder={
            preview?.nutrition ? `About ${preview.nutrition.calories}` : 'We estimate it'
          }
          placeholderTextColor={colors.subtle}
          value={calories}
          onChangeText={setCalories}
          keyboardType="number-pad"
          style={styles.input}
        />
        {caloriesInvalid && <Text style={text.danger}>Enter a whole number from 1 to 3000.</Text>}
      </View>

      <Button
        label="Check ingredients"
        variant="secondary"
        busy={busy === 'preview'}
        disabled={!store || servingCount === null || lines.length === 0 || busy !== null}
        onPress={check}
      />

      {preview && (
        <Card style={{ gap: space.sm }}>
          <Text style={text.heading}>At your store</Text>
          {preview.ingredients.map((i, idx) => (
            <View key={`${idx}-${i.line}`} style={styles.match}>
              <Text style={[text.body, { flex: 1 }]}>{i.line}</Text>
              {i.skipped ? (
                <Badge label="No need to buy" />
              ) : i.product ? (
                <Text style={[text.muted, styles.product]} numberOfLines={2}>
                  {i.product.name}
                </Text>
              ) : (
                <Badge label="Not found" tone="warning" />
              )}
            </View>
          ))}
          {preview.unpriced.length > 0 && (
            <Text style={text.muted}>
              Items not found won't be on your shopping list or in the price.
            </Text>
          )}
          {preview.nutrition ? (
            <Text style={styles.estimate}>
              About {preview.nutrition.calories} cal a serving · {preview.nutrition.proteinG} g
              protein · {preview.nutrition.carbsG} g carbs · {preview.nutrition.fatG} g fat
            </Text>
          ) : (
            <Text style={text.muted}>
              {preview.nutritionError ?? 'No estimate.'} Enter calories per serving above.
            </Text>
          )}
        </Card>
      )}

      {error && <Banner tone="danger">{error}</Banner>}

      <Button
        label="Save recipe"
        busy={busy === 'save'}
        disabled={!ready || caloriesInvalid || busy !== null}
        onPress={save}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 },
  field: { gap: space.xs },
  row: { flexDirection: 'row', gap: space.md },
  label: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
  input: {
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
  multiline: { minHeight: 140, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  linked: { fontFamily: fonts.medium, fontSize: 13, color: colors.primaryPressed },
  match: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  product: { flex: 1, textAlign: 'right' },
  estimate: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primaryPressed },
});
