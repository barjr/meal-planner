import Ionicons from '@expo/vector-icons/Ionicons';
import { formatCents, formatUnitPrice, type StoreSection } from '@meal-planner/core';
import { useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import type { ShoppingLine } from '../api/types';
import { KrogerCartButton } from '../components/KrogerCartButton';
import { Odometer } from '../components/Odometer';
import { Banner, EmptyState } from '../components/ui';
import { useApp } from '../state/AppState';
import { colors, fonts, radius, space, text } from '../theme';

export const SECTION_LABELS: Record<StoreSection, string> = {
  produce: 'Produce',
  'meat-seafood': 'Meat & seafood',
  'dairy-eggs': 'Dairy & eggs',
  bakery: 'Bakery',
  pantry: 'Pantry',
  'canned-goods': 'Canned goods',
  'grains-pasta': 'Grains & pasta',
  'spices-oils': 'Spices & oils',
  frozen: 'Frozen',
};

function Line({
  line,
  owned,
  onHand,
  onToggle,
  first,
  last,
}: {
  line: ShoppingLine;
  /** A pantry staple chosen in setup. */
  owned: boolean;
  /** Marked "I have this" for this week. */
  onHand: boolean;
  onToggle(): void;
  first: boolean;
  last: boolean;
}) {
  const skipped = owned || onHand;
  const detail = owned
    ? 'Already in your pantry'
    : onHand
      ? 'You have this · not in your total'
      : `${line.packages} × ${line.unitPriceCents === null ? 'no price' : formatCents(line.unitPriceCents)}${line.pricePerUnit ? ` · ${formatUnitPrice(line.pricePerUnit)}` : ''}`;
  return (
    <View
      style={[
        styles.line,
        first && styles.lineFirst,
        last && styles.lineLast,
        !first && styles.divider,
      ]}
    >
      <View
        style={styles.lineBody}
        accessible
        accessibilityLabel={`${line.name}, ${
          skipped
            ? 'already have it'
            : `${line.packages} at ${line.lineTotalCents === null ? 'no price' : formatCents(line.lineTotalCents)}`
        }`}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.name, skipped && styles.skippedName]}>{line.name}</Text>
          <Text style={text.muted}>{detail}</Text>
        </View>
        <Text style={[styles.price, skipped && { color: colors.muted }]}>
          {skipped ? '—' : line.lineTotalCents === null ? '?' : formatCents(line.lineTotalCents)}
        </Text>
      </View>
      {!owned && (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: onHand }}
          accessibilityLabel={`I have ${line.name}`}
          accessibilityHint="Takes it off the list and gives its cost back to your budget"
          onPress={onToggle}
          hitSlop={8}
          style={({ pressed }) => [
            styles.haveButton,
            onHand && styles.haveButtonOn,
            pressed && !onHand && { backgroundColor: colors.surfaceMuted },
          ]}
        >
          <Ionicons
            name={onHand ? 'checkmark-circle' : 'home-outline'}
            size={16}
            color={onHand ? colors.primaryPressed : colors.muted}
          />
          <Text style={[styles.haveLabel, onHand && { color: colors.primaryPressed }]}>
            {onHand ? 'Have it' : 'I have this'}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

export function ShoppingScreen() {
  const { state, toggleOnHand } = useApp();
  const [error, setError] = useState<string | null>(null);
  const plan = state.plan?.plan;
  if (!plan) {
    return <EmptyState title="No list yet" body="Plan a week first to get a shopping list." />;
  }
  const owned = new Set(state.profile.ownedStaples);
  const isOwned = (l: ShoppingLine) => owned.has(l.productId) && l.isStaple;
  const onHand = new Set(state.onHand ?? []);
  const isOnHand = (l: ShoppingLine) => !isOwned(l) && onHand.has(l.productId);
  const skip = (l: ShoppingLine) => isOwned(l) || isOnHand(l);
  const lines = plan.shoppingList.sections.flatMap((s) => s.lines);
  // Right after a tap the plan hasn't been priced again yet: take the item off now.
  const totalCents =
    plan.shoppingList.totalCents -
    lines.reduce((sum, l) => sum + (isOnHand(l) ? (l.lineTotalCents ?? 0) : 0), 0);
  const haveCount = lines.filter(isOnHand).length;
  const toggle = (productId: string) => {
    setError(null);
    toggleOnHand(productId).catch((err: Error) =>
      setError(`Couldn't update the list: ${err.message}`),
    );
  };
  const asOf = plan.pricesAsOf ? new Date(plan.pricesAsOf) : null;
  const itemCount = plan.shoppingList.sections.reduce(
    (n, s) => n + s.lines.filter((l) => !skip(l)).length,
    0,
  );

  return (
    <SectionList
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: space.xxl * 2 }}
      stickySectionHeadersEnabled={false}
      sections={plan.shoppingList.sections.map((s) => ({
        title: SECTION_LABELS[s.section],
        subtotalCents: s.lines.reduce((sum, l) => sum + (skip(l) ? 0 : (l.lineTotalCents ?? 0)), 0),
        data: s.lines,
      }))}
      keyExtractor={(l) => l.productId}
      renderSectionHeader={({ section }) => (
        <View style={styles.header}>
          <Text style={text.overline}>{section.title}</Text>
          <Text
            style={styles.subtotal}
            accessibilityLabel={`${section.title} subtotal ${formatCents(section.subtotalCents)}`}
          >
            {formatCents(section.subtotalCents)}
          </Text>
        </View>
      )}
      renderItem={({ item, index, section }) => (
        <Line
          line={item}
          owned={isOwned(item)}
          onHand={isOnHand(item)}
          onToggle={() => toggle(item.productId)}
          first={index === 0}
          last={index === section.data.length - 1}
        />
      )}
      ListHeaderComponent={
        <View style={styles.summary}>
          <View style={styles.totalCard}>
            <Text style={text.muted}>
              Estimated total · {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </Text>
            <Odometer
              testID="shopping-total"
              value={formatCents(totalCents)}
              style={styles.total}
            />
            <Text style={text.muted}>
              {state.profile.store?.name ?? 'Your store'}
              {asOf
                ? ` · prices as of ${asOf.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                : ''}
            </Text>
            <Text style={text.muted} testID="budget-left">
              {plan.budgetLeftCents >= 0
                ? `${formatCents(plan.budgetLeftCents)} left in your ${formatCents(plan.budgetCents)} budget`
                : `${formatCents(-plan.budgetLeftCents)} over your ${formatCents(plan.budgetCents)} budget`}
              {haveCount > 0
                ? ` · ${haveCount} ${haveCount === 1 ? 'item' : 'items'} you already have`
                : ''}
            </Text>
          </View>
          {error && <Banner tone="danger">{error}</Banner>}
          <KrogerCartButton
            items={plan.shoppingList.sections.flatMap((s) =>
              s.lines
                .filter((l) => !skip(l))
                .map((l) => ({ productId: l.productId, quantity: l.packages })),
            )}
          />
          <Text style={[text.muted, { paddingHorizontal: 4 }]}>
            Prices per oz or item help you compare other sizes and brands on the shelf.
          </Text>
          {plan.pricesStale && (
            <Banner>Kroger couldn't be reached, so some prices are from an earlier check.</Banner>
          )}
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  summary: { padding: space.lg, paddingBottom: 0, gap: space.md },
  totalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    gap: 2,
  },
  total: {
    fontFamily: fonts.display,
    fontSize: 32,
    letterSpacing: -0.8,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg + 4,
    paddingTop: space.xl,
    paddingBottom: space.sm,
  },
  subtotal: { fontFamily: fonts.semibold, fontSize: 13, color: colors.muted },
  lineBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  skippedName: { color: colors.muted, textDecorationLine: 'line-through' },
  haveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: space.sm + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  haveButtonOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  haveLabel: { fontFamily: fonts.medium, fontSize: 12, color: colors.muted },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: space.lg,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    gap: space.md,
  },
  lineFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  lineLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  divider: { borderTopWidth: 1, borderTopColor: colors.surfaceMuted },
  name: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
  price: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
});
