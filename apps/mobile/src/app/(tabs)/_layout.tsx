import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { colors, fonts, radius } from '../../theme';
import { headerOptions } from '../../theme/navigation';

type IconName = ComponentProps<typeof Ionicons>['name'];

const PILL_WIDTH = 56;
const PILL_HEIGHT = 28;

/** Outline icon, filled with a soft pill behind it when its tab is active. */
const icon =
  (name: IconName, activeName: IconName) =>
  ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    <View style={[styles.pill, focused && styles.pillActive]}>
      <Ionicons name={focused ? activeName : name} color={color as string} size={22} />
    </View>
  );

/**
 * The app's main sections, always one tap away. Swapping a meal and viewing a recipe
 * open on top of these and return with Back. New tabs pick up this styling from
 * screenOptions; give each one an icon pair.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        ...headerOptions,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 22, color: colors.text },
        headerTitleAlign: 'left',
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        // The icon box is only ~24-31 pt wide by default. On iOS and Android the pill's
        // padding would squeeze the icon to zero width there, so make room for it.
        tabBarIconStyle: { width: PILL_WIDTH, height: PILL_HEIGHT },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14 },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="week"
        options={{ title: 'This week', tabBarIcon: icon('calendar-outline', 'calendar') }}
      />
      <Tabs.Screen
        name="shopping"
        options={{ title: 'Shopping list', tabBarIcon: icon('cart-outline', 'cart') }}
      />
      <Tabs.Screen
        name="discover"
        options={{ title: 'Discover', tabBarIcon: icon('compass-outline', 'compass') }}
      />
      <Tabs.Screen
        name="setup"
        options={{ title: 'Household', tabBarIcon: icon('people-outline', 'people') }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: {
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  pillActive: { backgroundColor: colors.primarySoft },
});
