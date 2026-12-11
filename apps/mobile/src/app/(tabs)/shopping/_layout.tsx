import { Stack } from 'expo-router';
import { colors } from '../../../theme';
import { tabRootHeaderOptions } from '../../../theme/navigation';

/** Gives the tab its own header; the native tab bar has none. */
export default function Layout() {
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="index" options={{ ...tabRootHeaderOptions, title: 'Shopping list' }} />
    </Stack>
  );
}
