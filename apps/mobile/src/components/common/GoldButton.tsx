import React from 'react';
import {ActivityIndicator, StyleSheet, Text} from 'react-native';
import PressableScale from './PressableScale';
import {spacing, typography, useThemeColors, useThemedStyles, AppColors} from '../../theme';

interface Props {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  size?: 'sm' | 'md';
}

const GoldButton = ({label, onPress, disabled, loading, fullWidth, size = 'md'}: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  return (
    <PressableScale
    onPress={onPress}
    disabled={disabled || loading}
    accessibilityRole="button"
    accessibilityState={{disabled: Boolean(disabled || loading), busy: Boolean(loading)}}
    style={[
      styles.base,
      size === 'sm' && styles.sm,
      fullWidth && styles.fullWidth,
      (disabled || loading) && styles.disabled,
    ]}>
    {loading ? (
      <ActivityIndicator size="small" color={colors.text.onGold} />
    ) : (
      <Text style={[styles.label, size === 'sm' && styles.labelSm]}>{label}</Text>
    )}
  </PressableScale>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: 11,
    backgroundColor: colors.gold.default,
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
    fontWeight: typography.weight.bold,
    color: colors.text.onGold,
  },
  labelSm: {fontSize: typography.size.sm},
});

export default GoldButton;
