import { Stack } from 'expo-router';
import { colors } from '../../../theme';
import { headerOptions, tabRootHeaderOptions } from '../../../theme/navigation';

/** The Discover tab's own Stack: search, then a recipe opens on top within the tab. */
export default function Layout() {
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" options={{ ...tabRootHeaderOptions, title: 'Discover' }} />
      <Stack.Screen name="[id]" options={{ ...headerOptions, title: 'Recipe' }} />
    </Stack>
  );
}
