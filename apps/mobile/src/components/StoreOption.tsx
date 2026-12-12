import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Store } from '../api/types';
import { colors, fonts, space, text } from '../theme';

/**
 * One store in a pick-one list: name, address and a checkmark on the chosen store, like a
 * settings list on iOS or a radio list on Android.
 */
export function StoreOption({
  store,
  selected,
  first,
  onPress,
}: {
  store: Store;
  selected: boolean;
  first: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${store.name}, ${store.address.line1}, ${store.address.city}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !first && styles.divider,
        pressed && { backgroundColor: colors.surfaceMuted },
      ]}
    >
      <View style={styles.text}>
        <Text style={styles.name}>{store.name}</Text>
        <Text style={text.muted}>
          {store.address.line1}, {store.address.city}
        </Text>
      </View>
      {selected && <Ionicons name="checkmark" size={22} color={colors.primary} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm + 2,
  },
  divider: { borderTopWidth: 1, borderColor: colors.surfaceMuted },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
});
