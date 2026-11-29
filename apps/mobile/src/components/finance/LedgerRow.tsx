import React from 'react';
import {ActivityIndicator, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Icon from '../common/FeatherIcon';
import Badge from '../common/Badge';
import {spacing, typography, useThemeColors, useThemedStyles, AppColors} from '../../theme';
import {LedgerEntry, LedgerType} from '../../types/finance';
import {
  chargeStatusColor,
  chargeStatusLabel,
  getChargeDisplayStatus,
} from '../../utils/financeChargeStatus';
import {formatCurrency} from '../../utils/formatCurrency';
import {formatDisplayDate} from '../../utils/formatDate';
import {getRefundArrivalLabel, getRefundChannel} from '../../utils/refundArrival';

const TYPE_ICONS: Record<LedgerType, string> = {
  dues: 'file-text',
  levy: 'file-text',
  donation: 'gift',
  fine: 'alert-triangle',
  pledge: 'heart',
  other: 'file-plus',
  payment: 'arrow-up',
};

interface Props {
  entry: LedgerEntry;
  onDelete?: (entry: LedgerEntry) => void;
  onPay?: (entry: LedgerEntry) => void;
  onReverse?: (entry: LedgerEntry) => void;
  reversing?: boolean;
}

const LedgerRow = ({entry, onDelete, onPay, onReverse, reversing = false}: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);

  const isPayment = entry.type === 'payment';
  const date = entry.paidAt ?? entry.dueDate;
  const title =
    isPayment && entry.appliedChargeLabel
      ? `${entry.label} · ${entry.appliedChargeLabel}`
      : entry.label;
  const displayStatus = getChargeDisplayStatus(entry);
  // A reversed payment is not a payment any more. Leaving it badged PAID made
  // the dues ledger disagree with the balance it had just reopened.
  const isReversed = Boolean(entry.reversedAt);
  const badgeLabel = isReversed ? 'REVERSED' : chargeStatusLabel(displayStatus);
  const badgeColor = isReversed
    ? colors.status.error
    : chargeStatusColor(displayStatus);
  const refundLabel = getRefundArrivalLabel(
    entry.reversedAt,
    getRefundChannel(entry),
  );

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPay ? () => onPay(entry) : undefined}
      disabled={!onPay}
      activeOpacity={onPay ? 0.8 : 1}
    >
      <View
        style={[
          styles.iconBox,
          isPayment && styles.paymentIcon,
          isReversed && styles.reversedIcon,
        ]}
      >
        <Icon
          name={isReversed ? 'rotate-ccw' : TYPE_ICONS[entry.type]}
          size={16}
          color={
            isReversed
              ? colors.text.secondary
              : isPayment
                ? colors.status.success
                : colors.gold.default
          }
        />
      </View>
      <View style={styles.content}>
        <Text style={[styles.label, isReversed && styles.mutedText]}>{title}</Text>
        <Text style={styles.date}>{date ? formatDisplayDate(date) : 'No date'}</Text>
        {refundLabel ? <Text style={styles.refundNote}>{refundLabel}</Text> : null}
      </View>
      <View style={styles.trailing}>
        <Text
          style={[
            styles.amount,
            isPayment && !isReversed && styles.paymentAmount,
            isReversed && styles.reversedAmount,
          ]}
        >
          {isPayment ? '+' : '-'}
          {formatCurrency(entry.amount)}
        </Text>
        <Badge
          label={badgeLabel}
          color={badgeColor}
        />
      </View>
      {onDelete && (
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => onDelete(entry)}
          activeOpacity={0.8}
        >
          <Icon name="trash-2" size={16} color={colors.status.error} />
        </TouchableOpacity>
      )}
      {onReverse && (
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => onReverse(entry)}
          activeOpacity={0.8}
          disabled={reversing}
          accessibilityRole="button"
          accessibilityLabel={`Reverse ${title} payment of ${formatCurrency(entry.amount)}`}
        >
          {reversing ? (
            <ActivityIndicator size="small" color={colors.status.error} />
          ) : (
            <Icon name="rotate-ccw" size={16} color={colors.status.error} />
          )}
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.bg.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${colors.gold.default}18`,
  },
  paymentIcon: {backgroundColor: `${colors.status.success}18`},
  reversedIcon: {backgroundColor: `${colors.text.secondary}18`},
  content: {flex: 1, gap: spacing.xs},
  label: {fontSize: typography.size.base, fontWeight: typography.weight.semibold, color: colors.text.primary},
  mutedText: {color: colors.text.secondary},
  date: {fontSize: typography.size.sm, color: colors.text.secondary},
  refundNote: {fontSize: typography.size.xs, color: colors.gold.default},
  trailing: {alignItems: 'flex-end', gap: spacing.xs},
  deleteButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: `${colors.status.error}14`,
  },
  amount: {fontSize: typography.size.base, fontWeight: typography.weight.bold, color: colors.text.primary},
  paymentAmount: {color: colors.status.success},
  reversedAmount: {color: colors.text.secondary, textDecorationLine: 'line-through'},
});

// Memoized so ledger list re-renders skip unchanged rows.
export default React.memo(LedgerRow);
