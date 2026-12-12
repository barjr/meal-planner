import { StyleSheet } from 'react-native';

/**
 * Design tokens. Cool neutral background, white cards, near-black text and a single
 * emerald accent. The dark "ink" surfaces carry the plan totals.
 */
export const colors = {
  background: '#F5F6F8',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF0F3',
  text: '#111827',
  muted: '#5B6472',
  subtle: '#9AA1AC',
  border: '#E8EAED',
  borderStrong: '#D5D9DF',
  primary: '#047857',
  primaryPressed: '#065F46',
  primarySoft: '#E3F4EC',
  primaryText: '#FFFFFF',
  danger: '#B91C1C',
  dangerSurface: '#FEF2F2',
  warning: '#B45309',
  warningSurface: '#FFF7ED',
  warningBorder: '#F5C99B',
  info: '#1D4ED8',
  infoSurface: '#E8EEFB',
  // Dark totals card.
  ink: '#0F1F1A',
  inkRaised: '#172B24',
  inkTrack: '#24382F',
  inkMuted: '#A7C4B8',
  inkAccent: '#6EE7B7',
  inkBar: '#34D399',
  inkWarning: '#FDBA74',
  /** Over budget on the dark totals card: the same red as `danger`, lightened for ink. */
  inkDanger: '#FCA5A5',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const radius = { sm: 10, md: 14, lg: 18, xl: 24, pill: 999 };

/** Font families loaded in the root layout. Custom fonts carry their own weight. */
export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  display: 'PlusJakartaSans_800ExtraBold',
  displayBold: 'PlusJakartaSans_700Bold',
};

export const text = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 26, letterSpacing: -0.5, color: colors.text },
  heading: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted },
  danger: { fontFamily: fonts.semibold, fontSize: 13, color: colors.danger },
  /** Small uppercase label above a group, e.g. a shopping list section. */
  overline: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  /** Large figures such as totals. Tabular digits keep columns of prices aligned. */
  figure: {
    fontFamily: fonts.display,
    fontSize: 22,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
});

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const DAY_FULL_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
