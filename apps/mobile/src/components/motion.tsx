import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

/** How long one entrance takes. Short enough to never hold anyone up. */
export const ENTER_MS = 320;
/** Gap between items that enter one after another. */
export const STAGGER_MS = 45;
/** Items past this many enter together, so long lists don't trickle in. */
const MAX_STAGGER = 8;

/** Delay for the nth item of a staggered group. */
export function staggerDelay(index: number, base = 0): number {
  return base + Math.min(index, MAX_STAGGER) * STAGGER_MS;
}

/** Follows the system Reduce Motion setting, including changes while the app is open. */
export function useReduceMotion(): boolean {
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

/**
 * Fades its children in while sliding them a few points into place. Runs once, when it
 * mounts; give it a new `key` to play it again. With Reduce Motion on, children appear
 * in place with no movement. Uses the native driver, so it stays smooth while JS works.
 */
export function FadeIn({
  children,
  delay = 0,
  from = 'below',
  distance = 12,
  style,
}: {
  children: ReactNode;
  delay?: number;
  /** Where the content starts: below (rises up), or left/right (slides across). */
  from?: 'below' | 'left' | 'right';
  distance?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    const enter = Animated.timing(progress, {
      toValue: 1,
      duration: ENTER_MS,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    enter.start();
    return () => enter.stop();
  }, [progress, delay, reduceMotion]);

  const offset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [from === 'left' ? -distance : distance, 0],
  });
  const transform = from === 'below' ? [{ translateY: offset }] : [{ translateX: offset }];

  return (
    <Animated.View style={[style, { opacity: progress, transform }]}>{children}</Animated.View>
  );
}

/**
 * A bar that grows from the left to `fill` (0 to 1), easing each time `fill` changes.
 * Scales instead of resizing, so it runs on the native driver.
 */
export function GrowBar({
  fill,
  delay = 0,
  duration = 420,
  style,
}: {
  fill: number;
  delay?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      scale.setValue(fill);
      return;
    }
    const grow = Animated.timing(scale, {
      toValue: fill,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    grow.start();
    return () => grow.stop();
  }, [scale, fill, delay, duration, reduceMotion]);

  return (
    <Animated.View
      style={[
        { height: '100%', width: '100%', transformOrigin: 'left' },
        style,
        { transform: [{ scaleX: scale }] },
      ]}
    />
  );
}
