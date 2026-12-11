import { StyleSheet } from 'react-native';

export const colors = {
  background: '#F7F8F5',
  surface: '#FFFFFF',
  text: '#1B1F1A',
  muted: '#5F675D',
  border: '#DDE2DA',
  primary: '#2E7D32',
  primaryText: '#FFFFFF',
  danger: '#B3261E',
  dangerSurface: '#FCEEEE',
  warningSurface: '#FFF6E0',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export const text = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  heading: { fontSize: 17, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  danger: { fontSize: 13, color: colors.danger, fontWeight: '600' },
});

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
