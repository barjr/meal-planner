import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Recipe } from '../api/types';
import { Banner, Card } from '../components/ui';
import { useApp } from '../state/AppState';
import { colors, space, text } from '../theme';

export function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useApp();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .getRecipe(String(id))
      .then((r) => !cancelled && setRecipe(r))
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [api, id]);

  if (error)
    return (
      <View style={styles.page}>
        <Banner tone="danger">{error}</Banner>
      </View>
    );
  if (!recipe) return <ActivityIndicator style={{ marginTop: space.xl }} />;
  const n = recipe.nutrition;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.page}>
      <Text style={text.title}>{recipe.name}</Text>
      {recipe.creator && (
        <Text
          accessibilityRole="link"
          style={styles.link}
          onPress={() => Linking.openURL(recipe.creator!.profileUrl)}
        >
          Recipe by {recipe.creator.handle}
        </Text>
      )}
      <Text style={text.muted}>
        {recipe.prepMinutes} min · serves {recipe.servings}
        {recipe.dietTags.length ? ` · ${recipe.dietTags.join(', ')}` : ''}
      </Text>
      <Card style={styles.nutrition}>
        {[
          ['Calories', `${n.calories}`],
          ['Protein', `${n.proteinG} g`],
          ['Carbs', `${n.carbsG} g`],
          ['Fat', `${n.fatG} g`],
        ].map(([label, value]) => (
          <View key={label} style={styles.stat}>
            <Text style={text.heading}>{value}</Text>
            <Text style={text.muted}>{label}</Text>
          </View>
        ))}
      </Card>
      <Card>
        <Text style={text.heading}>
          Your serving: {recipe.servingSize ?? '1 serving'} · {n.calories} cal
        </Text>
        <Text style={text.muted}>
          Everyone eats one serving. This recipe makes {recipe.servings}. Nutrition above is per
          serving.
        </Text>
      </Card>
      <Card>
        <Text style={text.heading}>Ingredients</Text>
        {recipe.ingredients.map((i) => (
          <View key={i.productId}>
            <Text style={text.body}>• {i.name}</Text>
            <Text style={[text.muted, { marginLeft: space.md }]}>{i.display}</Text>
          </View>
        ))}
      </Card>
      <Card>
        <Text style={text.heading}>Steps</Text>
        {recipe.steps.map((step, idx) => (
          <Text key={idx} style={text.body}>
            {idx + 1}. {step}
          </Text>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: space.xl * 2 },
  nutrition: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '600' },
});
