import { colors, fonts } from './index';

/** Shared header look: flat, on the page background, with a bold display title. */
export const headerOptions = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: colors.background },
  headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 18, color: colors.text },
} as const;

/**
 * Header for the root screen of a tab: a large title on iOS that collapses as you
 * scroll, over the page background, so content slides under the glass tab bar.
 */
export const tabRootHeaderOptions = {
  ...headerOptions,
  headerLargeTitle: true,
  headerLargeTitleShadowVisible: false,
  headerLargeStyle: { backgroundColor: colors.background },
  headerLargeTitleStyle: { fontFamily: fonts.display, color: colors.text },
} as const;
