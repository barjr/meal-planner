import Ionicons from '@expo/vector-icons/Ionicons';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import {
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppStateProvider } from '../state/AppState';
import { FoodLogProvider } from '../state/foodLog';
import { colors } from '../theme';
import { headerOptions } from '../theme/navigation';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [loaded, error] = useFonts({
    // Load the icon font up front too, so tab and screen icons never render blank.
    ...Ionicons.font,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);

  // If a font fails to load, carry on with the system font rather than a blank screen.
  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <FoodLogProvider>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              ...headerOptions,
              headerTintColor: colors.text,
              // A solid header, so screen content always starts below it.
              headerTransparent: false,
              headerBackButtonDisplayMode: 'minimal',
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Back' }} />
            <Stack.Screen name="swap/[day]/[meal]" options={{ title: 'Swap a meal' }} />
            <Stack.Screen name="recipe/[id]" options={{ title: '' }} />
            <Stack.Screen name="add-recipe" options={{ title: 'Add a recipe' }} />
            <Stack.Screen name="kroger-connected" options={{ headerShown: false }} />
            {/* Setup has its own Back and Skip, so no header and no swipe away mid-step. */}
            <Stack.Screen
              name="onboarding"
              options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }}
            />
          </Stack>
        </FoodLogProvider>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
