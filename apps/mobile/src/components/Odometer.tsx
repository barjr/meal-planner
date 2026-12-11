import { useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const DURATION_MS = 550;

/**
 * Shows a formatted value such as "$14.62" or "25,200" and rolls each digit to its new
 * value when it changes, like an odometer. Other characters ($ , . %) stay still.
 *
 * The full value is rendered once as invisible text: it sizes the component, gives
 * screen readers and tests the plain value, and carries the testID. The rolling digits
 * are drawn over it and hidden from accessibility. With Reduce Motion on, digits jump
 * straight to their new values.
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
  const flat: TextStyle = StyleSheet.flatten([styles.text, style]) ?? {};
  const lineHeight = flat.lineHeight ?? Math.round((flat.fontSize ?? 14) * 1.25);
  const textStyle = [flat, { lineHeight }];
  const chars = [...value];

  return (
    <View style={styles.wrap}>
      <Text testID={testID} numberOfLines={1} style={[textStyle, styles.sizer]}>
        {value}
      </Text>
      <View
        style={styles.overlay}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {chars.map((c, i) => {
          // Key by place from the right, so the ones digit stays the ones digit when
          // the number gains or loses a digit ($9.99 -> $10.00).
          const key = chars.length - i;
          return /\d/.test(c) ? (
            <DigitColumn key={key} digit={Number(c)} lineHeight={lineHeight} style={textStyle} />
          ) : (
            <Text key={key} style={textStyle}>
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
}: {
  digit: number;
  lineHeight: number;
  style: StyleProp<TextStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const offset = useSharedValue(-digit * lineHeight);

  useEffect(() => {
    const to = -digit * lineHeight;
    offset.value = reduceMotion
      ? to
      : withTiming(to, {
          duration: DURATION_MS,
          easing: Easing.out(Easing.cubic),
          reduceMotion: ReduceMotion.System,
        });
  }, [digit, lineHeight, reduceMotion, offset]);

  const rolling = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));

  return (
    <View style={{ height: lineHeight, overflow: 'hidden' }}>
      <Animated.View style={rolling}>
        {DIGITS.map((d) => (
          <Text key={d} style={style}>
            {d}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start' },
  // Equal-width digits keep the rolling columns lined up with the text underneath.
  text: { fontVariant: ['tabular-nums'] },
  sizer: { opacity: 0 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' },
});
