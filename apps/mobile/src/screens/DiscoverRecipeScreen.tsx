import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { DiscoverRecipe } from '../api/types';
import { Chip } from '../components/Chip';
import { Banner, Button, Card } from '../components/ui';
import { useApp } from '../state/AppState';
import { discoverRecipeId, placeRecipe } from '../state/discoverPlan';
import { useFavorites } from '../state/favorites';
import { colors, DAY_NAMES, fonts, radius, space, text } from '../theme';
import { SpoonacularCredit } from './DiscoverScreen';
import { todayIndex } from './WeekScreen';

type PlanMeal = 'breakfast' | 'lunch' | 'dinner';
const MEALS: Array<[PlanMeal, string]> = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['dinner', 'Dinner'],
];

/**
 * Puts a Discover recipe into one meal of the week. The server prices its ingredients
 * at the household's store, so the budget, calories and shopping list all update.
 */
export function AddToWeek({ recipe }: { recipe: DiscoverRecipe }) {
  const router = useRouter();
  const { state, api, setPlan, planRequest } = useApp();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(todayIndex());
  const [meal, setMeal] = useState<PlanMeal>('dinner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = state.plan;
  if (!current) {
    return (
      <Text style={text.muted}>
        Plan your week first, then you can add this recipe to any meal.
      </Text>
    );
  }
  if (!open) {
    return <Button label="Add to my week" variant="secondary" onPress={() => setOpen(true)} />;
  }

  const id = discoverRecipeId(meal, recipe.id);
  const replacing = current.plan.meals.find((m) => m.day === day && m.meal === meal);
  const already = replacing?.recipeId === id;

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const selection = placeRecipe(current!.selection, day, meal, id);
      setPlan(await api.evaluatePlan(planRequest(), selection));
      setOpen(false);
      router.navigate('/week');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Text style={text.heading}>Add to my week</Text>
      <Text style={text.overline}>Day</Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {DAY_NAMES.map((name, d) => (
          <Chip
            key={name}
            role="radio"
            label={name}
            selected={d === day}
            onPress={() => setDay(d)}
          />
        ))}
      </View>
      <Text style={text.overline}>Meal</Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        {MEALS.map(([value, label]) => (
          <Chip
            key={value}
            role="radio"
            label={label}
            selected={value === meal}
            onPress={() => setMeal(value)}
          />
        ))}
      </View>
      {replacing && (
        <Text style={text.muted}>
          {already
            ? 'Already in your week here.'
            : `Replaces ${replacing.isLeftover ? 'leftovers' : replacing.name}.`}
        </Text>
      )}
      {error && <Banner tone="danger">{error}</Banner>}
      <Button
        label={`Add to ${DAY_NAMES[day]} ${meal}`}
        onPress={add}
        busy={busy}
        disabled={already}
      />
      <Button label="Cancel" variant="secondary" onPress={() => setOpen(false)} />
    </Card>
  );
}

/** One recipe found through Spoonacular, fetched live each time it is opened. */
export function DiscoverRecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useApp();
  const fav = useFavorites();
  const [recipe, setRecipe] = useState<DiscoverRecipe | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getDiscoverRecipe(Number(id))
      .then((r) => !cancelled && setRecipe(r))
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [api, id]);

  if (error) {
    return (
      <View style={styles.page}>
        <Banner tone="danger">{error}</Banner>
      </View>
    );
  }
  if (!recipe) return <ActivityIndicator style={{ marginTop: space.xl }} />;

  const saved = fav.isFavorite(recipe.id);
  const facts = [
    recipe.caloriesPerServing !== null && `1 serving = ${recipe.caloriesPerServing} cal`,
    `makes ${recipe.servings}`,
    recipe.readyInMinutes !== null && `${recipe.readyInMinutes} min`,
  ].filter(Boolean);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.page}>
      {recipe.image && (
        <Image
          source={{ uri: recipe.image }}
          style={styles.image}
          accessibilityLabel={recipe.title}
          accessibilityIgnoresInvertColors
        />
      )}
      <Text style={text.title}>{recipe.title}</Text>
      {recipe.sourceUrl ? (
        <Text
          accessibilityRole="link"
          style={styles.link}
          onPress={() => Linking.openURL(recipe.sourceUrl!)}
        >
          Recipe from {recipe.sourceName ?? 'the original site'}
        </Text>
      ) : (
        recipe.sourceName && <Text style={text.muted}>Recipe from {recipe.sourceName}</Text>
      )}
      <Text style={text.muted}>{facts.join(' · ')}</Text>
      <Button
        label={saved ? '★ Saved' : '☆ Save recipe'}
        variant={saved ? 'secondary' : 'primary'}
        onPress={() => fav.toggle(recipe)}
      />
      <AddToWeek recipe={recipe} />
      <Card>
        <Text style={text.heading}>Ingredients</Text>
        {recipe.ingredients.map((line, i) => (
          <Text key={i} style={text.body}>
            • {line}
          </Text>
        ))}
      </Card>
      <Card>
        <Text style={text.heading}>Steps</Text>
        {recipe.steps.length ? (
          recipe.steps.map((step, i) => (
            <Text key={i} style={text.body}>
              {i + 1}. {step}
            </Text>
          ))
        ) : (
          <Text style={text.muted}>See the original recipe for the steps.</Text>
        )}
      </Card>
      <Text style={text.muted}>
        Adding a recipe to your week prices its ingredients at your Kroger store. Anything we can't
        find there is listed on the week screen so you can buy it separately.
      </Text>
      <SpoonacularCredit />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  image: { width: '100%', aspectRatio: 556 / 370, borderRadius: radius.lg },
  link: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 15 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
