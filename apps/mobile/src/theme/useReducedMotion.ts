import {useEffect, useState} from 'react';
import {AccessibilityInfo} from 'react-native';

/**
 * Whether the user has asked the system to reduce motion.
 *
 * Components should keep giving feedback when this is true and change its
 * character: cross-fade instead of travel, drop scale and overshoot, keep the
 * opacity and colour changes that carry meaning.
 */
export const useReducedMotion = () => {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) {
        setReduceMotion(enabled);
      }
    });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return reduceMotion;
};
