import { formatCents, formatUnitPrice, type StoreSection } from '@meal-planner/core';
import { SectionList, StyleSheet, Text, View } from 'react-native';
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
  first,
  last,
}: {
  line: ShoppingLine;
  owned: boolean;
  first: boolean;
  last: boolean;
}) {
  return (
    <View
      style={[
        styles.line,
        first && styles.lineFirst,
        last && styles.lineLast,
        !first && styles.divider,
      ]}
      accessibilityLabel={`${line.name}, ${line.packages} at ${line.lineTotalCents === null ? 'no price' : formatCents(line.lineTotalCents)}`}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.name, owned && { color: colors.muted }]}>{line.name}</Text>
        <Text style={text.muted}>
          {owned
            ? 'Already in your pantry'
            : `${line.packages} × ${line.unitPriceCents === null ? 'no price' : formatCents(line.unitPriceCents)}${line.pricePerUnit ? ` · ${formatUnitPrice(line.pricePerUnit)}` : ''}`}
        </Text>
      </View>
      <Text style={[styles.price, owned && { color: colors.muted }]}>
        {owned ? '—' : line.lineTotalCents === null ? '?' : formatCents(line.lineTotalCents)}
      </Text>
    </View>
  );
}

export function ShoppingScreen() {
  const { state } = useApp();
  const plan = state.plan?.plan;
  if (!plan) {
    return <EmptyState title="No list yet" body="Plan a week first to get a shopping list." />;
  }
  const owned = new Set(state.profile.ownedStaples);
  const isOwned = (l: ShoppingLine) => owned.has(l.productId) && l.isStaple;
  const asOf = plan.pricesAsOf ? new Date(plan.pricesAsOf) : null;
  const itemCount = plan.shoppingList.sections.reduce(
    (n, s) => n + s.lines.filter((l) => !isOwned(l)).length,
    0,
  );

  return (
    <SectionList
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: space.xxl * 2 }}
      stickySectionHeadersEnabled={false}
      sections={plan.shoppingList.sections.map((s) => ({
        title: SECTION_LABELS[s.section],
        subtotalCents: s.lines.reduce(
          (sum, l) => sum + (isOwned(l) ? 0 : (l.lineTotalCents ?? 0)),
          0,
        ),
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
              value={formatCents(plan.shoppingList.totalCents)}
              style={styles.total}
            />
            <Text style={text.muted}>
              {state.profile.store?.name ?? 'Your store'}
              {asOf
                ? ` · prices as of ${asOf.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
                : ''}
            </Text>
          </View>
          <KrogerCartButton
            items={plan.shoppingList.sections.flatMap((s) =>
              s.lines
                .filter((l) => !isOwned(l))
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
