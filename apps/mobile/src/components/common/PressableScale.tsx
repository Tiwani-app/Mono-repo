import React, {useCallback, useMemo, useRef} from 'react';
import {
  Animated,
  GestureResponderEvent,
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import {motion, springParams} from '../../theme/motion';
import {useReducedMotion} from '../../theme/useReducedMotion';

/**
 * A touchable that answers the finger the instant it lands.
 *
 * Two things make this feel different from TouchableOpacity:
 *
 * 1. Feedback happens on press-down, not on release. The moment lag appears,
 *    the sense of touching the thing directly falls off a cliff.
 * 2. It springs. A spring is interruptible by nature - Animated.spring starts
 *    from the value's current on-screen position, so a double-tap or a
 *    press-drag-release never jumps, it redirects from wherever it visibly is.
 *
 * Animated.createAnimatedComponent(Pressable) keeps this a single element, so
 * dropping it in where a TouchableOpacity was leaves layout untouched.
 */
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** How far it shrinks. Defaults to the standard control depth. */
  scaleTo?: number;
  children?: React.ReactNode;
}

const PressableScale = ({
  style,
  scaleTo = motion.pressScale,
  onPressIn,
  onPressOut,
  disabled,
  hitSlop = motion.hitSlop,
  children,
  ...rest
}: PressableScaleProps) => {
  const reduceMotion = useReducedMotion();
  // 0 = at rest, 1 = held down. One value drives both scale and opacity, so
  // they can never disagree about how pressed the control is.
  const pressed = useRef(new Animated.Value(0)).current;

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      Animated.spring(pressed, {
        toValue: 1,
        ...springParams(motion.springs.press),
      }).start();
      onPressIn?.(event);
    },
    [onPressIn, pressed],
  );

  const handlePressOut = useCallback(
    (event: GestureResponderEvent) => {
      Animated.spring(pressed, {
        toValue: 0,
        ...springParams(motion.springs.release),
      }).start();
      onPressOut?.(event);
    },
    [onPressOut, pressed],
  );

  const animatedStyle = useMemo(() => {
    /**
     * A disabled control contributes no animated style at all.
     *
     * It never animates anyway - presses do not fire - and an animated
     * `opacity` would be applied *after* the caller's style, overriding
     * whatever dimming they use to show the control is unavailable. That made
     * every disabled button in the app look live.
     */
    if (disabled) {
      return null;
    }

    const opacity = pressed.interpolate({
      inputRange: [0, 1],
      outputRange: [1, motion.pressOpacity],
    });

    // Under reduced motion the control still responds, it just does not
    // travel: the fade stays, the scale is dropped.
    if (reduceMotion) {
      return {opacity};
    }

    return {
      opacity,
      transform: [
        {
          scale: pressed.interpolate({
            inputRange: [0, 1],
            outputRange: [1, scaleTo],
          }),
        },
      ],
    };
  }, [disabled, pressed, reduceMotion, scaleTo]);

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      hitSlop={hitSlop}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, animatedStyle]}>
      {children}
    </AnimatedPressable>
  );
};

export default PressableScale;
