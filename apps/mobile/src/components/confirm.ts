import { Alert, Platform } from 'react-native';

/**
 * Asks before a step that throws work away, in the platform's own dialog: an iOS alert
 * with a red action, a Material dialog on Android, and the browser's confirm on web
 * (where React Native's Alert does nothing).
 */
export function confirmDestructive({
  title,
  message,
  confirmLabel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm(): void;
}): void {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}
