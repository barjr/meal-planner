import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { colors } from '../../theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

const icon =
  (name: IconName) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={color as string} size={size} />
  );

/**
 * The app's three main sections, always one tap away. Swapping a meal and viewing a
 * recipe open on top of these and return with Back.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { color: colors.text },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="week"
        options={{ title: 'This week', tabBarIcon: icon('calendar-outline') }}
      />
      <Tabs.Screen
        name="shopping"
        options={{ title: 'Shopping list', tabBarIcon: icon('cart-outline') }}
      />
      <Tabs.Screen
        name="setup"
        options={{ title: 'Household', tabBarIcon: icon('people-outline') }}
      />
    </Tabs>
  );
}
