import { colors, fonts } from './index';

/** Shared header look: flat, on the page background, with a bold display title. */
export const headerOptions = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: colors.background },
  headerTitleStyle: { fontFamily: fonts.displayBold, fontSize: 18, color: colors.text },
} as const;
