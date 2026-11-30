import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '../common/FeatherIcon';
import PressableScale from '../common/PressableScale';
import {
  motion,
  spacing,
  typography,
  useThemeColors,
  useThemedStyles,
  AppColors,
} from '../../theme';
import { EXPENSE_CATEGORY_LABELS, ExpenseRequest } from '../../types/expense';
import {
  EXPENSE_STATUS_LABELS,
  needsEvidenceWarning,
} from '../../utils/expenseAccess';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatDisplayDate } from '../../utils/formatDate';

interface Props {
  expense: ExpenseRequest;
  /** The office it is waiting on, when it is waiting on one. */
  waitingOn?: string | null;
  showClaimant?: boolean;
  onPress: () => void;
}

const statusColor = (expense: ExpenseRequest, colors: AppColors) => {
  switch (expense.status) {
    case 'paid':
      return colors.status.success;
    case 'rejected':
    case 'cancelled':
      return colors.status.error;
    case 'on_hold':
      return colors.gold.default;
    case 'approved_awaiting_payment':
      return colors.status.info;
    default:
      return colors.text.secondary;
  }
};

const ExpenseRow = ({ expense, waitingOn, showClaimant, onPress }: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const muted = expense.status === 'cancelled';

  return (
    <PressableScale
      style={[styles.row, muted && styles.muted]}
      onPress={onPress}
      scaleTo={motion.pressScaleCard}
      accessibilityRole="button">
      <View style={styles.main}>
        <Text style={styles.title} numberOfLines={1}>
          {expense.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {EXPENSE_CATEGORY_LABELS[expense.category]}
          {showClaimant ? ` · ${expense.memberName}` : ''}
          {expense.spentAt ? ` · ${formatDisplayDate(expense.spentAt)}` : ''}
        </Text>
        <View style={styles.badges}>
          <Text style={[styles.status, { color: statusColor(expense, colors) }]}>
            {EXPENSE_STATUS_LABELS[expense.status]}
          </Text>
          {waitingOn ? (
            <Text style={styles.waiting} numberOfLines={1}>
              {` · with ${waitingOn}`}
            </Text>
          ) : null}
        </View>
        {/*
          A claim with no receipt is payable, but it is the weak case. Say so
          here so an approver never has to open the row to find out.
        */}
        {needsEvidenceWarning(expense) ? (
          <View style={styles.noReceipt}>
            <Icon name="alert-triangle" size={12} color={colors.gold.default} />
            <Text style={styles.noReceiptText} numberOfLines={1}>
              No receipt attached
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.amount}>{formatCurrency(expense.amount)}</Text>
    </PressableScale>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 72,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 12,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
    },
    muted: { opacity: 0.55 },
    main: { flex: 1, gap: 2 },
    title: {
      fontSize: typography.size.md,
      fontWeight: typography.weight.semibold,
      color: colors.text.primary,
    },
    meta: {
      fontSize: typography.size.sm,
      color: colors.text.secondary,
    },
    badges: { flexDirection: 'row', alignItems: 'center' },
    status: {
      fontSize: typography.size.xs,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.trackingCaps,
    },
    waiting: {
      flex: 1,
      fontSize: typography.size.xs,
      color: colors.text.tertiary,
    },
    noReceipt: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: 2,
    },
    noReceiptText: {
      fontSize: typography.size.xs,
      color: colors.gold.default,
    },
    amount: {
      fontSize: typography.size.md,
      fontWeight: typography.weight.bold,
      color: colors.text.primary,
    },
  });

export default ExpenseRow;
