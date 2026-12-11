import { useLocalSearchParams } from 'expo-router';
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
import { Banner, Button, Card } from '../components/ui';
import { useApp } from '../state/AppState';
import { useFavorites } from '../state/favorites';
import { colors, fonts, radius, space, text } from '../theme';
import { SpoonacularCredit } from './DiscoverScreen';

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
        Not part of your weekly plan yet: plans use our own recipes, priced at your Kroger store.
      </Text>
      <SpoonacularCredit />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  image: { width: '100%', aspectRatio: 556 / 370, borderRadius: radius.lg },
  link: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 15 },
});
