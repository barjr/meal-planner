import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, fonts, radius, space, text } from '../theme';

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
}: {
  label: string;
  onPress(): void;
  /** "destructive" is an outlined button with red text, for deleting or removing. */
  variant?: 'primary' | 'secondary' | 'destructive';
  disabled?: boolean;
  busy?: boolean;
}) {
  const primary = variant === 'primary';
  const labelColor = primary
    ? colors.primaryText
    : variant === 'destructive'
      ? colors.danger
      : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        pressed && (primary ? styles.primaryPressed : styles.secondaryPressed),
        (disabled || busy) && styles.disabled,
      ]}
    >
      {/* The label stays laid out while busy, hidden under the spinner, so the button
          keeps its size instead of shrinking around the spinner. */}
      <Text style={[styles.buttonText, { color: labelColor }, busy && styles.hidden]}>{label}</Text>
      {busy && <ActivityIndicator color={labelColor} style={styles.spinner} />}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** A small rounded label, e.g. "Current" or "Trending". */
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'primary' | 'warning';
}) {
  const palette = {
    neutral: { backgroundColor: colors.surfaceMuted, color: colors.text },
    primary: { backgroundColor: colors.primarySoft, color: colors.primaryPressed },
    warning: { backgroundColor: colors.warningSurface, color: colors.warning },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.backgroundColor }]}>
      <Text style={[styles.badgeText, { color: palette.color }]}>{label}</Text>
    </View>
  );
}

export function Banner({
  children,
  tone = 'warning',
}: {
  children: ReactNode;
  tone?: 'warning' | 'danger';
}) {
  const danger = tone === 'danger';
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        danger
          ? { backgroundColor: colors.dangerSurface, borderColor: '#F7CACA' }
          : { backgroundColor: colors.warningSurface, borderColor: colors.warningBorder },
      ]}
    >
      <Text style={text.body}>{children}</Text>
    </View>
  );
}

/** A centered message with an optional action, for screens with nothing to show yet. */
export function EmptyState({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <Text style={[text.title, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[text.body, { textAlign: 'center', color: colors.muted }]}>{body}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  primary: { backgroundColor: colors.primary },
  primaryPressed: { backgroundColor: colors.primaryPressed },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  secondaryPressed: { backgroundColor: colors.surfaceMuted },
  disabled: { opacity: 0.5 },
  buttonText: { fontFamily: fonts.semibold, fontSize: 16 },
  hidden: { opacity: 0 },
  spinner: { position: 'absolute' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.lg,
    gap: space.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 3,
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11 },
  banner: { borderRadius: radius.md, borderWidth: 1, padding: space.md },
  empty: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: space.xl,
    gap: space.lg,
  },
});
