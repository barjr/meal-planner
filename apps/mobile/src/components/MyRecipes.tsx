import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RecipeSummary } from '../api/types';
import { useApp } from '../state/AppState';
import { colors, fonts, radius, space, text } from '../theme';
import { Button } from './ui';

/**
 * Recipes the user added, by hand or from a link. They're priced at Kroger like our
 * own recipes, so the planner and swaps can use them. Refreshed whenever the tab is
 * shown, so a recipe just added or deleted is reflected.
 */
export function MyRecipes() {
  const router = useRouter();
  const { api } = useApp();
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      api
        .listMyRecipes()
        .then((r) => !cancelled && setRecipes(r))
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }, [api]),
  );

  return (
    <View style={{ gap: space.sm }}>
      <Text style={text.overline}>My recipes</Text>
      {recipes.length > 0 && (
        <View style={styles.card}>
          {recipes.map((r, i) => (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${r.name}`}
              onPress={() => router.push(`/recipe/${r.id}`)}
              style={({ pressed }) => [
                styles.row,
                i > 0 && styles.divider,
                pressed && { backgroundColor: colors.background },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>{r.name}</Text>
                <Text style={text.muted}>
                  {`${r.mealType.charAt(0).toUpperCase()}${r.mealType.slice(1)} · ${r.calories} cal a serving`}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
            </Pressable>
          ))}
        </View>
      )}
      <Button label="Add a recipe" variant="secondary" onPress={() => router.push('/add-recipe')} />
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
  name: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
});
