import { formatCents, formatUnitPrice, type StoreSection } from '@meal-planner/core';
import { SectionList, StyleSheet, Text, View } from 'react-native';
import type { ShoppingLine } from '../api/types';
import { Banner } from '../components/ui';
import { useApp } from '../state/AppState';
import { colors, space, text } from '../theme';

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

function Line({ line, owned }: { line: ShoppingLine; owned: boolean }) {
  return (
    <View
      style={styles.line}
      accessibilityLabel={`${line.name}, ${line.packages} at ${line.lineTotalCents === null ? 'no price' : formatCents(line.lineTotalCents)}`}
    >
      <View style={{ flex: 1 }}>
        <Text style={text.body}>{line.name}</Text>
        <Text style={text.muted}>
          {owned
            ? 'Already in your pantry'
            : `${line.packages} × ${line.unitPriceCents === null ? 'no price' : formatCents(line.unitPriceCents)}${line.pricePerUnit ? ` · ${formatUnitPrice(line.pricePerUnit)}` : ''}`}
        </Text>
      </View>
      <Text style={text.body}>
        {owned ? '—' : line.lineTotalCents === null ? '?' : formatCents(line.lineTotalCents)}
      </Text>
    </View>
  );
}

export function ShoppingScreen() {
  const { state } = useApp();
  const plan = state.plan?.plan;
  if (!plan) {
    return (
      <View style={{ padding: space.lg }}>
        <Text style={text.body}>Plan a week first to get a shopping list.</Text>
      </View>
    );
  }
  const owned = new Set(state.profile.ownedStaples);
  const asOf = plan.pricesAsOf ? new Date(plan.pricesAsOf) : null;

  return (
    <SectionList
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: space.xl * 2 }}
      sections={plan.shoppingList.sections.map((s) => ({
        title: SECTION_LABELS[s.section],
        data: s.lines,
      }))}
      keyExtractor={(l) => l.productId}
      renderSectionHeader={({ section }) => <Text style={styles.header}>{section.title}</Text>}
      renderItem={({ item }) => (
        <Line line={item} owned={owned.has(item.productId) && item.isStaple} />
      )}
      ListHeaderComponent={
        <View style={styles.summary}>
          <Text style={text.title} testID="shopping-total">
            {formatCents(plan.shoppingList.totalCents)}
          </Text>
          <Text style={text.muted}>
            {state.profile.store?.name ?? 'Your store'}
            {asOf
              ? ` · prices as of ${asOf.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
              : ''}
          </Text>
          <Text style={text.muted}>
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
  summary: { padding: space.lg, gap: space.xs },
  header: {
    backgroundColor: colors.background,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xs,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    fontSize: 13,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: space.md,
  },
});
