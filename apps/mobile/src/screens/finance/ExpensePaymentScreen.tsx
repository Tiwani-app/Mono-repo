import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CalendarDateField from '../../components/common/CalendarDateField';
import EmptyState from '../../components/common/EmptyState';
import FeedbackModal, {
  FeedbackModalProps,
} from '../../components/common/FeedbackModal';
import GoldButton from '../../components/common/GoldButton';
import KeyboardAwareScroll from '../../components/common/KeyboardAwareScroll';
import ScreenHeader from '../../components/common/ScreenHeader';
import { useExpenses } from '../../hooks/useExpenses';
import { useAuthStore } from '../../store/authStore';
import { payExpense } from '../../services/expenseService';
import {
  spacing,
  typography,
  useThemeColors,
  useThemedStyles,
  AppColors,
} from '../../theme';
import { fromDateInput, toDateInput } from '../../utils/expenseDates';
import { formatCurrency } from '../../utils/formatCurrency';
import { safeGoBack } from '../../utils/navigation';
import { isAdmin } from '../../utils/roleGuard';

/**
 * The treasurer's record of an outgoing payment.
 *
 * Method and reference are required, not optional: without them a payment
 * cannot be traced back later, and a claim marked paid with nothing to point
 * at is the one record nobody can settle an argument with.
 */
const ExpensePaymentScreen = ({ navigation, route }: any) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const requestId: string = route?.params?.requestId;
  const { user } = useAuthStore();
  const { findExpense } = useExpenses(user?.uid ?? null, isAdmin(user));
  const expense = findExpense(requestId);

  const [paidAt, setPaidAt] = useState(toDateInput(new Date()));
  const [method, setMethod] = useState('Bank transfer');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modal, setModal] = useState<FeedbackModalProps | null>(null);
  const closeModal = () => setModal(null);

  if (!expense) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Record payment" showBack onBack={() => safeGoBack(navigation, "FinanceAdmin")} />
        <EmptyState
          icon="!"
          title="Not found"
          message="This expense is no longer available to you."
        />
      </SafeAreaView>
    );
  }

  const canSubmit = method.trim() && reference.trim() && !submitting;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await payExpense({
        requestId: expense.id,
        paidAt: fromDateInput(paidAt),
        method: method.trim(),
        reference: reference.trim(),
        note: note.trim(),
      });
      setModal({
        visible: true,
        type: 'success',
        title: 'Marked as paid',
        message: `${expense.memberName} has been told the payment is on its way.`,
        onPrimary: () => {
          closeModal();
          safeGoBack(navigation, "FinanceAdmin");
        },
      });
    } catch (error) {
      setModal({
        visible: true,
        type: 'error',
        title: 'Could not record payment',
        message:
          error instanceof Error ? error.message : 'Something went wrong.',
        onPrimary: closeModal,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Record payment" showBack onBack={() => safeGoBack(navigation, "FinanceAdmin")} />
      <KeyboardAwareScroll contentStyle={styles.body}>
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>{expense.title}</Text>
          <Text style={styles.summaryAmount}>{formatCurrency(expense.amount)}</Text>
          <Text style={styles.summaryMeta}>Claimed by {expense.memberName}</Text>
        </View>

        <CalendarDateField label="DATE PAID" value={paidAt} onChange={setPaidAt} />

        <Text style={styles.label}>HOW IT WAS PAID</Text>
        <TextInput
          style={styles.input}
          value={method}
          onChangeText={setMethod}
          placeholder="Bank transfer"
          placeholderTextColor={colors.text.tertiary}
        />

        <Text style={styles.label}>REFERENCE</Text>
        <TextInput
          style={styles.input}
          value={reference}
          onChangeText={setReference}
          placeholder="Transaction reference"
          placeholderTextColor={colors.text.tertiary}
        />
        <Text style={styles.hint}>
          Required, so this payment can be traced later.
        </Text>

        <Text style={styles.label}>NOTE</Text>
        <TextInput
          style={[styles.input, styles.multiline]}
          value={note}
          onChangeText={setNote}
          placeholder="Optional"
          placeholderTextColor={colors.text.tertiary}
          multiline
          textAlignVertical="top"
        />

        <GoldButton
          label="Mark as paid"
          onPress={handleSubmit}
          disabled={!canSubmit}
          loading={submitting}
          fullWidth
        />
      </KeyboardAwareScroll>

      {modal ? <FeedbackModal {...modal} /> : null}
    </SafeAreaView>
  );
};

// Clears the bottom tab bar so the last control is never tucked behind it.
const TAB_BAR_CLEARANCE = 120;

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg.secondary },
    body: { padding: spacing.lg, gap: spacing.md, paddingBottom: TAB_BAR_CLEARANCE },
    summary: {
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      gap: spacing.xs,
    },
    summaryTitle: {
      fontSize: typography.size.md,
      fontWeight: typography.weight.semibold,
      color: colors.text.primary,
    },
    summaryAmount: {
      fontSize: typography.size.xxl,
      fontWeight: typography.weight.black,
      letterSpacing: typography.tracking.xxl,
      color: colors.text.primary,
    },
    summaryMeta: { fontSize: typography.size.sm, color: colors.text.secondary },
    label: {
      fontSize: typography.size.xs,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.trackingCaps,
      color: colors.text.secondary,
      marginTop: spacing.sm,
    },
    input: {
      minHeight: 48,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      backgroundColor: colors.bg.card,
      color: colors.text.primary,
      paddingHorizontal: spacing.md,
      fontSize: typography.size.md,
    },
    multiline: { minHeight: 88, paddingTop: spacing.md },
    hint: { fontSize: typography.size.xs, color: colors.text.tertiary },
  });

export default ExpensePaymentScreen;
