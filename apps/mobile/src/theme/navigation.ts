import { colors, fonts } from './index';

/** Shared header look: flat, on the page background, with a bold display title. */
export const headerOptions = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: colors.background },
  headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 18, color: colors.text },
} as const;

/**
 * Header for the root screen of a tab: a standard, always-visible title in the display
 * font. Large collapsing titles left an empty band above the first card at the top of
 * the scroll on iOS, with the title only appearing once you scrolled, so they're off.
 */
export const tabRootHeaderOptions = {
  ...headerOptions,
  headerTitleAlign: 'left',
  headerTitleStyle: { fontFamily: fonts.display, fontSize: 22, color: colors.text },
} as const;
