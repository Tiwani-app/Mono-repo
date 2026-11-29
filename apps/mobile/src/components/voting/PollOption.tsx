import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {Image} from 'expo-image';
import PressableScale from '../common/PressableScale';
import ProgressBar from '../common/ProgressBar';
import {motion, spacing, typography, useThemedStyles, AppColors} from '../../theme';
import {PollOption as PollOptionType} from '../../types/voting';

interface Props {
  option: PollOptionType;
  totalVotes: number;
  selected: boolean;
  showResult: boolean;
  onSelect: () => void;
  disabled: boolean;
}

const PollOption = ({option, totalVotes, selected, showResult, onSelect, disabled}: Props) => {
  const styles = useThemedStyles(createStyles);

  const percent = totalVotes > 0 ? option.voteCount / totalVotes : 0;

  return (
    <PressableScale
      style={[styles.card, selected && styles.selected]}
      onPress={onSelect}
      disabled={disabled}
      scaleTo={motion.pressScaleCard}
      accessibilityRole="button"
      accessibilityState={{selected, disabled: Boolean(disabled)}}>
      {option.imageURL && (
        <Image
          source={{uri: option.imageURL}}
          style={styles.optionImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={120}
        />
      )}
      <View style={styles.row}>
        <View style={[styles.radio, selected && styles.radioSelected]} />
        <Text style={styles.label}>{option.label}</Text>
        {showResult && <Text style={styles.percent}>{Math.round(percent * 100)}%</Text>}
      </View>
      {showResult && <ProgressBar value={percent} />}
    </PressableScale>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  card: {
    minHeight: 56,
    padding: spacing.lg,
    gap: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.card,
  },
  selected: {borderColor: colors.gold.default, backgroundColor: `${colors.gold.default}12`},
  optionImage: {
    width: '100%',
    height: 180,
    borderRadius: 8,
    backgroundColor: colors.bg.elevated,
  },
  row: {flexDirection: 'row', alignItems: 'center', gap: spacing.md},
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.text.tertiary,
  },
  radioSelected: {borderColor: colors.gold.default, backgroundColor: colors.gold.default},
  label: {flex: 1, fontSize: typography.size.base, color: colors.text.primary},
  percent: {fontSize: typography.size.sm, color: colors.gold.light},
});

export default PollOption;
