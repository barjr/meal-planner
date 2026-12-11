import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const ODOMETER_DURATION_MS = 550;

/**
 * Shows a formatted value such as "$14.62" or "25,200" and rolls each digit to its new
 * value when it changes, like an odometer. Other characters ($ , . %) stay still.
 *
 * The visible row is the only thing drawn, so nothing has to line up with anything
 * else: each digit is a column of 0-9 clipped to exactly one line, as wide as its
 * widest digit. The plain value is kept as an invisible, absolutely positioned text for
 * screen readers and tests, and carries the testID. With Reduce Motion on, digits jump
 * straight to their new values.
 *
 * Uses React Native's Animated with the native driver, so it runs smoothly in Expo Go
 * without extra setup.
 */
export function Odometer({
  value,
  style,
  testID,
}: {
  value: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const reduceMotion = useReduceMotion();
  const flat: TextStyle = StyleSheet.flatten(style) ?? {};
  const lineHeight = flat.lineHeight ?? Math.round((flat.fontSize ?? 14) * 1.3);
  const charStyle: StyleProp<TextStyle> = [flat, styles.char, { lineHeight, height: lineHeight }];
  const chars = [...value];

  return (
    <View style={styles.wrap}>
      <Text testID={testID} style={styles.spoken} numberOfLines={1}>
        {value}
      </Text>
      <View
        style={[styles.row, { height: lineHeight }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {chars.map((c, i) => {
          // Key by place from the right, so the ones digit stays the ones digit when
          // the number gains or loses a digit ($9.99 -> $10.00).
          const key = chars.length - i;
          return /\d/.test(c) ? (
            <DigitColumn
              key={key}
              digit={Number(c)}
              lineHeight={lineHeight}
              style={charStyle}
              reduceMotion={reduceMotion}
            />
          ) : (
            <Text key={key} style={charStyle}>
              {c}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

function DigitColumn({
  digit,
  lineHeight,
  style,
  reduceMotion,
}: {
  digit: number;
  lineHeight: number;
  style: StyleProp<TextStyle>;
  reduceMotion: boolean;
}) {
  const offset = useRef(new Animated.Value(-digit * lineHeight)).current;

  useEffect(() => {
    const to = -digit * lineHeight;
    if (reduceMotion) {
      offset.setValue(to);
      return;
    }
    const roll = Animated.timing(offset, {
      toValue: to,
      duration: ODOMETER_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    roll.start();
    return () => roll.stop();
  }, [digit, lineHeight, reduceMotion, offset]);

  return (
    <View style={{ height: lineHeight, overflow: 'hidden' }}>
      <Animated.View style={{ transform: [{ translateY: offset }] }}>
        {DIGITS.map((d) => (
          <Text key={d} style={style}>
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

/** Follows the system Reduce Motion setting, including changes while the app is open. */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => mounted && setReduce(on))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'flex-start', overflow: 'hidden' },
  // Equal-width digits where the font supports it; columns size to their widest digit
  // either way, so the row never overlaps.
  char: { fontVariant: ['tabular-nums'], includeFontPadding: false },
  // Present for screen readers and tests but takes no space and isn't seen.
  spoken: { position: 'absolute', opacity: 0, left: 0, top: 0 },
});
