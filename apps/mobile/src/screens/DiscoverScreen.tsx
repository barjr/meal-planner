import Ionicons from '@expo/vector-icons/Ionicons';
import type { DietTag } from '@meal-planner/core';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Keyboard,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { DiscoverSummary } from '../api/types';
import { MyRecipes } from '../components/MyRecipes';
import { TrendingRecipes } from '../components/TrendingRecipes';
import { Banner, Button } from '../components/ui';
import { useApp } from '../state/AppState';
import { useFavorites } from '../state/favorites';
import { colors, fonts, radius, space, text } from '../theme';

export const SPOONACULAR_URL = 'https://spoonacular.com/food-api';

/** "Powered by spoonacular", linking back as the free plan requires. */
export function SpoonacularCredit() {
  return (
    <Text
      accessibilityRole="link"
      style={[text.muted, styles.credit]}
      onPress={() => Linking.openURL(SPOONACULAR_URL)}
    >
      Recipe search powered by spoonacular
    </Text>
  );
}

function ResultRow({
  item,
  onPress,
  first,
  last,
}: {
  item: DiscoverSummary;
  onPress(): void;
  first: boolean;
  last: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${item.title}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        first && styles.rowFirst,
        last && styles.rowLast,
        !first && styles.divider,
        pressed && { backgroundColor: colors.background },
      ]}
    >
      {item.image ? (
        <Image source={{ uri: item.image }} style={styles.thumb} accessibilityIgnoresInvertColors />
      ) : (
        <View style={styles.thumb} />
      )}
      <Text style={[text.body, { flex: 1 }]}>{item.title}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
    </Pressable>
  );
}

/**
 * Search recipes from around the web through Spoonacular. These are for browsing and
 * saving; weekly plans use our own recipes, which are priced at Kroger.
 */
export function DiscoverScreen() {
  const router = useRouter();
  const { state, api } = useApp();
  const fav = useFavorites();
  const [query, setQuery] = useState('');
  const [matchDiets, setMatchDiets] = useState(true);
  const [results, setResults] = useState<DiscoverSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const diets = useMemo(
    () => [...new Set(state.profile.members.flatMap((m) => m.restrictions))] as DietTag[],
    [state.profile.members],
  );

  async function search(offset = 0, match = matchDiets) {
    const q = query.trim();
    if (q.length < 2 || busy) return;
    // Put the keyboard away so the results and the tab bar are in view.
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      const res = await api.searchRecipes(q, match ? diets : [], offset);
      setResults(offset === 0 ? res.results : [...(results ?? []), ...res.results]);
      setTotal(res.total);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const showing = results ?? fav.favorites;
  const open = (id: number) => {
    Keyboard.dismiss();
    router.push(`/discover/${id}`);
  };
  const clear = () => {
    setQuery('');
    setResults(null);
    setError(null);
  };

  return (
    <FlatList
      testID="discover-list"
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={showing}
      keyExtractor={(r) => String(r.id)}
      renderItem={({ item, index }) => (
        <ResultRow
          item={item}
          first={index === 0}
          last={index === showing.length - 1}
          onPress={() => open(item.id)}
        />
      )}
      ListHeaderComponent={
        <View style={styles.header}>
          <View style={styles.searchField}>
            <Ionicons name="search" size={18} color={colors.muted} />
            <TextInput
              accessibilityLabel="Search recipes"
              placeholder="Search recipes, e.g. chicken soup"
              placeholderTextColor={colors.muted}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => search()}
              returnKeyType="search"
              submitBehavior="blurAndSubmit"
              enterKeyHint="search"
              autoCorrect={false}
              style={styles.input}
            />
            {busy ? (
              <ActivityIndicator color={colors.primary} accessibilityLabel="Searching" />
            ) : query.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                hitSlop={10}
                onPress={clear}
              >
                <Ionicons name="close-circle" size={18} color={colors.subtle} />
              </Pressable>
            ) : null}
          </View>
          {diets.length > 0 && (
            <View style={styles.switchRow}>
              <Text style={[text.body, { flex: 1 }]}>
                Match your household's diets ({diets.join(', ')})
              </Text>
              <Switch
                accessibilityLabel="Match your household's diets"
                value={matchDiets}
                onValueChange={(on) => {
                  setMatchDiets(on);
                  // Refresh results already on screen, since there's no Search button.
                  if (results) void search(0, on);
                }}
              />
            </View>
          )}
          {/* The keyboard's Search key runs the search, as in the platform's own apps. */}
          {error && <Banner tone="danger">{error}</Banner>}
          {!results && <MyRecipes />}
          {!results && <TrendingRecipes />}
          <Text style={text.overline}>
            {results ? `${total.toLocaleString('en-US')} recipes found` : 'Saved recipes'}
          </Text>
        </View>
      }
      ListEmptyComponent={
        <Text style={[text.muted, styles.empty]}>
          {results
            ? 'No recipes matched. Try another search.'
            : 'Search for a recipe and tap the star to save it here.'}
        </Text>
      }
      ListFooterComponent={
        <View style={styles.footer}>
          {results && results.length < total && (
            <Button
              label="Show more"
              variant="secondary"
              busy={busy}
              onPress={() => search(results.length)}
            />
          )}
          {results && (
            <Button
              label="Back to saved recipes"
              variant="secondary"
              onPress={() => {
                Keyboard.dismiss();
                setResults(null);
              }}
            />
          )}
          <Text style={text.muted}>
            These recipes come from other websites. Weekly plans use our own recipes, which are
            priced at your Kroger store.
          </Text>
          <SpoonacularCredit />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  header: { padding: space.lg, gap: space.md },
  searchField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    paddingVertical: space.md,
    fontSize: 16,
    color: colors.text,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  // Rows join into one card, like the days on the week screen.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginHorizontal: space.lg,
    padding: space.md,
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
  },
  rowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  rowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.surfaceMuted },
  thumb: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  empty: { paddingHorizontal: space.lg },
  footer: { padding: space.lg, gap: space.md },
  credit: { textDecorationLine: 'underline' },
});
