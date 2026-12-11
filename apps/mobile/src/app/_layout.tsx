import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppStateProvider } from '../state/AppState';
import { colors } from '../theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerTintColor: colors.primary,
            // A solid header, so screen content always starts below it.
            headerTransparent: false,
            headerStyle: { backgroundColor: colors.surface },
            headerTitleStyle: { color: colors.text },
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="setup" options={{ title: 'Your household' }} />
          <Stack.Screen name="week" options={{ title: 'This week' }} />
          <Stack.Screen name="swap/[day]/[meal]" options={{ title: 'Swap meal' }} />
          <Stack.Screen name="recipe/[id]" options={{ title: 'Recipe' }} />
          <Stack.Screen name="shopping" options={{ title: 'Shopping list' }} />
        </Stack>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
