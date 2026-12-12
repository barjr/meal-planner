import { colors } from './index';

/**
 * Shared header look: flat, on the page background. Titles use the system font, like
 * the platform's own apps; the display face stays inside the page content.
 */
export const headerOptions = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: colors.background },
  headerTitleStyle: { color: colors.text },
} as const;

/**
 * Header for the root screen of a tab: a standard, always-visible bold title. Large
 * collapsing titles left an empty band above the first card at the top of the scroll on
 * iOS, with the title only appearing once you scrolled, so they're off.
 */
export const tabRootHeaderOptions = {
  ...headerOptions,
  headerTitleAlign: 'left',
  headerTitleStyle: { fontSize: 22, fontWeight: '700', color: colors.text },
} as const;
