import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { colors, fonts, radius } from '../../theme';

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
 * Web only: native tabs have no tab bar at the bottom on web, so web keeps a JavaScript
 * tab bar styled like the app. Each tab's Stack draws its header.
 *
 * Add new tabs here too, with an Ionicons pair.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        // The default icon box is too narrow for the pill, so make room for it.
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
        name="today"
        options={{ title: 'Today', tabBarIcon: icon('restaurant-outline', 'restaurant') }}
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
