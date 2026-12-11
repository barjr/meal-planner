import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RecipeSummary } from '../api/types';
import { useApp } from '../state/AppState';
import { colors, fonts, radius, space, text } from '../theme';

/**
 * The hand-curated Trending collection: our recipes inspired by TikTok creators, each
 * credited to its creator. These are priced at Kroger and can go in the weekly plan.
 * Hidden while there are none.
 */
export function TrendingRecipes() {
  const router = useRouter();
  const { api } = useApp();
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .listTrending()
      .then((r) => !cancelled && setRecipes(r))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [api]);

  if (!recipes.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={text.overline}>Trending on TikTok</Text>
      <View style={styles.card}>
        {recipes.map((r, i) => (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={`Open ${r.name}${r.creatorHandle ? ` by ${r.creatorHandle}` : ''}`}
            onPress={() => router.push(`/recipe/${r.id}`)}
            style={({ pressed }) => [
              styles.row,
              i > 0 && styles.divider,
              pressed && { backgroundColor: colors.background },
            ]}
          >
            <View style={styles.icon}>
              <Ionicons name="logo-tiktok" size={16} color={colors.surface} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.name}>{r.name}</Text>
              <Text style={text.muted}>
                {[r.creatorHandle && `by ${r.creatorHandle}`, `${r.calories} cal a serving`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  divider: { borderTopWidth: 1, borderTopColor: colors.surfaceMuted },
  icon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
});
