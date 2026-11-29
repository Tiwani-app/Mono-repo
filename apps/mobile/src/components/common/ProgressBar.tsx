import React, {useEffect, useRef} from 'react';
import {Animated, StyleSheet, View} from 'react-native';
import {useThemeColors, useThemedStyles, AppColors} from '../../theme';
import {motion, springParams} from '../../theme/motion';
import {useReducedMotion} from '../../theme/useReducedMotion';

interface Props {
  value: number;
  color?: string;
  height?: number;
}

const ProgressBar = ({value, color, height = 4}: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReducedMotion();
  const resolvedColor = color ?? colors.gold.default;

  const target = Math.min(Math.max(value, 0), 1);
  const progress = useRef(new Animated.Value(target)).current;

  useEffect(() => {
    // Reduced motion: land on the new value without travelling to it.
    if (reduceMotion) {
      progress.setValue(target);
      return;
    }

    // A width cannot run on the native driver, but a progress bar changes
    // when data arrives rather than under a finger, so the JS driver is fine
    // here. Critically damped, so the fill never overshoots past the figure
    // it is reporting.
    Animated.spring(progress, {
      toValue: target,
      ...springParams(motion.springs.standard, false),
    }).start();
  }, [progress, reduceMotion, target]);

  const width = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
    extrapolate: 'clamp',
  });

  return (
    <View style={[styles.track, {height}]}>
      <Animated.View
        style={[
          styles.fill,
          {
            width,
            backgroundColor: resolvedColor,
            height,
          },
        ]}
      />
    </View>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: colors.border.subtle,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {borderRadius: 2},
});

export default ProgressBar;
