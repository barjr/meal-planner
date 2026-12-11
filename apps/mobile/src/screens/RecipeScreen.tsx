import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Recipe } from '../api/types';
import { TikTokEmbed } from '../components/TikTokEmbed';
import { Badge, Banner, Card } from '../components/ui';
import { useApp } from '../state/AppState';
import { colors, fonts, radius, space, text } from '../theme';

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
  if (!recipe) return <ActivityIndicator color={colors.primary} style={{ marginTop: space.xl }} />;
  const n = recipe.nutrition;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.page}>
      <View style={{ gap: space.sm }}>
        <Text style={text.title}>{recipe.name}</Text>
        <View style={styles.tags}>
          <Badge label={`${recipe.prepMinutes} min`} />
          <Badge label={`Makes ${recipe.servings}`} />
          {recipe.dietTags.map((t) => (
            <Badge key={t} label={t.charAt(0).toUpperCase() + t.slice(1)} />
          ))}
          {recipe.isTrending && <Badge label="Trending" tone="primary" />}
        </View>
      </View>

      {recipe.creator && (
        <Card style={styles.creator}>
          <View style={styles.avatar}>
            <Ionicons name="logo-tiktok" size={18} color={colors.surface} />
          </View>
          <Text
            accessibilityRole="link"
            style={styles.creatorText}
            onPress={() => Linking.openURL(recipe.creator!.profileUrl)}
          >
            Recipe by {recipe.creator.handle}
          </Text>
          <Text
            accessibilityRole="link"
            style={styles.link}
            onPress={() => Linking.openURL(recipe.creator!.videoUrl)}
          >
            Open in TikTok
          </Text>
        </Card>
      )}
      {recipe.creator && (
        <TikTokEmbed
          videoUrl={recipe.creator.videoUrl}
          title={`${recipe.name} by ${recipe.creator.handle} on TikTok`}
        />
      )}

      <View style={styles.stats}>
        {[
          ['Calories', `${n.calories}`],
          ['Protein', `${n.proteinG} g`],
          ['Carbs', `${n.carbsG} g`],
          ['Fat', `${n.fatG} g`],
        ].map(([label, value]) => (
          <View key={label} style={styles.stat}>
            <Text style={styles.statValue}>{value}</Text>
            <Text style={text.muted}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.serving}>
        <Text style={styles.servingTitle}>
          Your serving: {recipe.servingSize ?? '1 serving'} · {n.calories} cal
        </Text>
        <Text style={[text.muted, { color: colors.primaryPressed }]}>
          Everyone eats one serving. This recipe makes {recipe.servings}. Nutrition above is per
          serving.
        </Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Text style={styles.sectionTitle}>Ingredients</Text>
        <Card style={styles.listCard}>
          {recipe.ingredients.map((i, idx) => (
            <View key={i.productId} style={[styles.ingredient, idx > 0 && styles.divider]}>
              <Text style={[text.body, { flex: 1 }]}>{i.name}</Text>
              <Text style={text.muted}>{i.display}</Text>
            </View>
          ))}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <Text style={styles.sectionTitle}>Steps</Text>
        <Card style={{ gap: space.md }}>
          {recipe.steps.map((step, idx) => (
            <View key={idx} style={styles.step}>
              <View style={styles.stepNumber}>
                <Text style={styles.stepNumberText}>{idx + 1}</Text>
              </View>
              <Text style={[text.body, { flex: 1, lineHeight: 22 }]}>{step}</Text>
            </View>
          ))}
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl * 2 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  creator: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  creatorText: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  link: { fontFamily: fonts.semibold, fontSize: 14, color: colors.primary, padding: space.sm },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statValue: { fontFamily: fonts.display, fontSize: 17, color: colors.text },
  serving: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.xs,
  },
  servingTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.primaryPressed },
  sectionTitle: { fontFamily: fonts.displayBold, fontSize: 18, color: colors.text },
  listCard: { paddingVertical: space.xs, gap: 0 },
  ingredient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
  },
  divider: { borderTopWidth: 1, borderColor: colors.surfaceMuted },
  step: { flexDirection: 'row', gap: space.md },
  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.surface },
});
