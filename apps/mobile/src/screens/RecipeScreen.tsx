import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Recipe, Selection } from '../api/types';
import { confirmDestructive } from '../components/confirm';
import { TikTokEmbed } from '../components/TikTokEmbed';
import { Badge, Banner, Button, Card } from '../components/ui';
import { useApp } from '../state/AppState';
import { colors, fonts, radius, space, text } from '../theme';

/** True when a week's meals include the recipe. */
export function weekUses(selection: Selection | null | undefined, id: string): boolean {
  if (!selection) return false;
  return [
    ...selection.breakfast,
    ...selection.lunch,
    ...selection.dinner,
    ...selection.snack,
  ].includes(id);
}

export function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { api, state } = useApp();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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
  const mine = recipe.origin === 'user';
  const inWeek = weekUses(state.plan?.selection ?? state.pendingSelection, recipe.id);
  const link = recipe.link;

  async function remove() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteRecipe(recipe!.id);
      router.back();
    } catch (err) {
      setDeleteError((err as Error).message);
      setDeleting(false);
    }
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.page}>
      <View style={{ gap: space.sm }}>
        <Text style={text.title} accessibilityRole="header">
          {recipe.name}
        </Text>
        <View style={styles.tags}>
          <Badge label={`${recipe.prepMinutes} min`} />
          <Badge label={`Makes ${recipe.servings}`} />
          {recipe.dietTags.map((t) => (
            <Badge key={t} label={t.charAt(0).toUpperCase() + t.slice(1)} />
          ))}
          {recipe.isTrending && <Badge label="Trending" tone="primary" />}
          {mine && <Badge label="My recipe" tone="primary" />}
        </View>
      </View>

      {link && (
        <Card style={styles.creator}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.creatorText}>From {link.siteName}</Text>
            <Text style={text.muted}>The steps are on the original page.</Text>
          </View>
          <Text
            accessibilityRole="link"
            style={styles.link}
            onPress={() => Linking.openURL(link.url)}
          >
            View full recipe on {link.siteName}
          </Text>
        </Card>
      )}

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
          serving{recipe.nutritionEstimated ? ', estimated from the ingredients' : ''}.
        </Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Text style={styles.sectionTitle}>Ingredients</Text>
        <Card style={styles.listCard}>
          {recipe.ingredients.map((i, idx) => (
            <View key={i.productId} style={[styles.ingredient, idx > 0 && styles.divider]}>
              {/* The amount to use leads, like a cookbook; the store product follows. */}
              <Text style={styles.amount}>{i.display}</Text>
              <Text style={[text.body, { flex: 1 }]}>{i.name}</Text>
            </View>
          ))}
        </Card>
        {recipe.unpricedIngredients && recipe.unpricedIngredients.length > 0 && (
          <Banner>
            Not found at your store, so not on the shopping list:{' '}
            {recipe.unpricedIngredients.join(', ')}
          </Banner>
        )}
      </View>

      {recipe.steps.length > 0 && (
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
      )}

      {mine && (
        <View style={{ gap: space.sm }}>
          {inWeek ? (
            <Text style={text.muted}>
              This recipe is in your week. Swap it out before deleting it.
            </Text>
          ) : (
            <Button
              label="Delete recipe"
              variant="destructive"
              busy={deleting}
              onPress={() =>
                confirmDestructive({
                  title: 'Delete this recipe?',
                  message: "It can't be undone.",
                  confirmLabel: 'Delete',
                  onConfirm: () => void remove(),
                })
              }
            />
          )}
          {deleteError && <Banner tone="danger">{deleteError}</Banner>}
        </View>
      )}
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
  amount: {
    width: 104,
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.text,
  },
  ingredient: {
    flexDirection: 'row',
    alignItems: 'flex-start',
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
