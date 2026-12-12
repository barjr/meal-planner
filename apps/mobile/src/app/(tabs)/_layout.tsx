import Ionicons from '@expo/vector-icons/Ionicons';
import { NativeTabs, type SFSymbolIcon } from 'expo-router/native-tabs';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';
import { colors } from '../../theme';

const { Trigger } = NativeTabs;

type SFSymbol = Exclude<SFSymbolIcon['sf'], object | undefined>;
type IoniconName = ComponentProps<typeof Ionicons>['name'];

/**
 * SF Symbols on iOS; Ionicons drawn to images on Android. Drawing icons to images isn't
 * available on web, so web shows its tab bar with labels only.
 */
function tabIcon(sf: SFSymbol, sfSelected: SFSymbol, icon: IoniconName, iconSelected: IoniconName) {
  if (Platform.OS === 'web') return { sf: { default: sf, selected: sfSelected } };
  return {
    sf: { default: sf, selected: sfSelected },
    src: {
      default: <Trigger.VectorIcon family={Ionicons} name={icon} />,
      selected: <Trigger.VectorIcon family={Ionicons} name={iconSelected} />,
    },
  };
}

/**
 * The app's main sections, always one tap away, in the platform's own tab bar: Liquid
 * Glass on iOS 26, a translucent bar on earlier iOS, and Material navigation on
 * Android. Swapping a meal and viewing a recipe open on top of these and return with
 * Back. Each tab is a folder with its own Stack for its header.
 *
 * To add a tab, add a folder here and a Trigger with an SF Symbol for iOS and an
 * Ionicons pair for Android and web.
 */
export default function TabsLayout() {
  return (
    <NativeTabs
      tintColor={colors.primary}
      iconColor={{ default: colors.muted, selected: colors.primary }}
      labelStyle={{ default: { color: colors.muted }, selected: { color: colors.primary } }}
      // Material indicator pill behind the selected icon on Android.
      indicatorColor={colors.primarySoft}
      minimizeBehavior="onScrollDown"
    >
      <Trigger name="week">
        <Trigger.Icon {...tabIcon('calendar', 'calendar', 'calendar-outline', 'calendar')} />
        <Trigger.Label>This week</Trigger.Label>
      </Trigger>
      <Trigger name="today">
        <Trigger.Icon
          {...tabIcon('fork.knife', 'fork.knife', 'restaurant-outline', 'restaurant')}
        />
        <Trigger.Label>Today</Trigger.Label>
      </Trigger>
      <Trigger name="shopping">
        <Trigger.Icon {...tabIcon('cart', 'cart.fill', 'cart-outline', 'cart')} />
        <Trigger.Label>Shopping list</Trigger.Label>
      </Trigger>
      <Trigger name="discover">
        <Trigger.Icon {...tabIcon('safari', 'safari.fill', 'compass-outline', 'compass')} />
        <Trigger.Label>Discover</Trigger.Label>
      </Trigger>
      <Trigger name="setup">
        <Trigger.Icon {...tabIcon('person.2', 'person.2.fill', 'people-outline', 'people')} />
        <Trigger.Label>Household</Trigger.Label>
      </Trigger>
    </NativeTabs>
  );
}
