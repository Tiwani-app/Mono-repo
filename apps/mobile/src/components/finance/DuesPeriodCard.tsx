import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Badge from '../common/Badge';
import Icon from '../common/FeatherIcon';
import ProgressBar from '../common/ProgressBar';
import {spacing, typography, useThemeColors, useThemedStyles, AppColors} from '../../theme';
import {DuesPeriod} from '../../types/finance';
import {formatCurrency} from '../../utils/formatCurrency';

interface Props {
  onDelete?: (period: DuesPeriod) => void;
  onPress?: () => void;
  period: DuesPeriod;
}

const DuesPeriodCard = ({onDelete, onPress, period}: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);

  const statusColor =
    period.status === 'settled'
      ? colors.status.success
      : period.status === 'overdue'
        ? colors.status.error
        : colors.gold.default;

  return (
    <TouchableOpacity
      activeOpacity={0.84}
      disabled={!onPress}
      onPress={onPress}
      style={styles.card}
    >
      <View style={styles.row}>
        <View style={styles.content}>
          <Text style={styles.name}>{period.name}</Text>
          <Text style={styles.amount}>{formatCurrency(period.amount)} per member</Text>
        </View>
        <View style={styles.badgeRow}>
          <Badge label={period.status.toUpperCase()} color={statusColor} />
          {onDelete && (
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => onDelete(period)}
              activeOpacity={0.8}
            >
              <Icon name="trash-2" size={16} color={colors.status.error} />
            </TouchableOpacity>
          )}
          {onPress && !onDelete && (
            <Icon name="chevron-right" size={18} color={colors.text.tertiary} />
          )}
        </View>
      </View>
      <Text style={styles.progressLabel}>
        {period.paidCount}/{period.totalMembers} paid
      </Text>
      <ProgressBar value={period.totalMembers > 0 ? period.paidCount / period.totalMembers : 0} color={statusColor} />
    </TouchableOpacity>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.bg.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  row: {flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md},
  badgeRow: {alignItems: 'flex-end', gap: spacing.sm},
  content: {flex: 1, gap: spacing.xs},
  name: {fontSize: typography.size.md, fontWeight: typography.weight.bold, color: colors.text.primary},
  amount: {fontSize: typography.size.sm, color: colors.text.secondary},
  progressLabel: {fontSize: typography.size.sm, color: colors.text.secondary},
  deleteButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: `${colors.status.error}14`,
  },
});

export default DuesPeriodCard;
