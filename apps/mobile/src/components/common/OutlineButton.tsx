import React from 'react';
import {StyleSheet, Text} from 'react-native';
import PressableScale from './PressableScale';
import {spacing, typography, useThemeColors, useThemedStyles, AppColors} from '../../theme';

interface Props {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
  color?: string;
  size?: 'sm' | 'md';
}

const OutlineButton = ({
  label,
  onPress,
  disabled,
  fullWidth,
  color,
  size = 'md',
}: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const resolvedColor = color ?? colors.gold.default;
  return (
    <PressableScale
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityState={{disabled: Boolean(disabled)}}
    style={[
      styles.base,
      size === 'sm' && styles.sm,
      {borderColor: resolvedColor},
      fullWidth && styles.fullWidth,
      disabled && styles.disabled,
    ]}>
    <Text style={[styles.label, size === 'sm' && styles.labelSm, {color: resolvedColor}]}>
      {label}
    </Text>
  </PressableScale>
  );
};

// Signature is fixed by useThemedStyles; these styles are colour-free.
const createStyles = (_colors: AppColors) => StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: 11,
    borderWidth: 1.5,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sm: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: 8,
  },
  fullWidth: {width: '100%'},
  disabled: {opacity: 0.45},
  label: {
    fontSize: typography.size.md,
    fontWeight: typography.weight.semibold,
  },
  labelSm: {fontSize: typography.size.sm},
});

export default OutlineButton;
