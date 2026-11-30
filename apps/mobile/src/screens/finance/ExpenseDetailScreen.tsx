import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import EmptyState from '../../components/common/EmptyState';
import Icon from '../../components/common/FeatherIcon';
import FeedbackModal, {
  FeedbackModalProps,
} from '../../components/common/FeedbackModal';
import GoldButton from '../../components/common/GoldButton';
import OutlineButton from '../../components/common/OutlineButton';
import ScreenHeader from '../../components/common/ScreenHeader';
import PressableScale from '../../components/common/PressableScale';
import ReasonPromptModal from '../../components/finance/ReasonPromptModal';
import { useExpenses } from '../../hooks/useExpenses';
import {
  approveExpense,
  cancelExpense,
  getEvidenceDownloadUrl,
  holdExpense,
  rejectExpense,
  releaseExpense,
} from '../../services/expenseService';
import { useAuthStore } from '../../store/authStore';
import {
  spacing,
  typography,
  useThemeColors,
  useThemedStyles,
  AppColors,
} from '../../theme';
import { EXPENSE_CATEGORY_LABELS } from '../../types/expense';
import {
  EXPENSE_STATUS_LABELS,
  canCancelExpense,
  canHoldExpense,
  canPayExpense,
  canReleaseExpense,
  canResubmitExpense,
  canReviewExpense,
  stepTitle,
} from '../../utils/expenseAccess';
import { formatCurrency } from '../../utils/formatCurrency';
import { formatDisplayDate } from '../../utils/formatDate';
import { safeGoBack } from '../../utils/navigation';
import { isAdmin } from '../../utils/roleGuard';

type Prompt = 'reject' | 'hold' | null;

const ExpenseDetailScreen = ({ navigation, route }: any) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const requestId: string = route?.params?.requestId;
  const { user } = useAuthStore();
  const admin = isAdmin(user);
  const { findExpense, settings, loading } = useExpenses(user?.uid ?? null, admin);
  const expense = findExpense(requestId);

  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [modal, setModal] = useState<FeedbackModalProps | null>(null);
  const closeModal = () => setModal(null);

  if (!expense) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Expense" showBack onBack={() => safeGoBack(navigation, "FinanceAdmin")} />
        <EmptyState
          icon="🧾"
          title={loading ? 'Loading' : 'Not found'}
          message={
            loading
              ? 'Fetching this expense.'
              : 'This expense is no longer available to you.'
          }
        />
      </SafeAreaView>
    );
  }

  const uid = user?.uid ?? null;
  const waitingOn = stepTitle(settings, expense.currentStep);

  /**
   * `leaves` marks the actions that finish this person's involvement, so the
   * success modal returns them to the list instead of leaving them on a claim
   * they can no longer act on. Approving, rejecting and cancelling are done
   * with; a hold or a release is not, because the treasurer stays with the
   * claim to release or pay it.
   */
  const act = async (
    work: () => Promise<unknown>,
    title: string,
    success: string,
    leaves = false,
  ) => {
    setBusy(true);
    try {
      await work();
      setModal({
        visible: true,
        type: 'success',
        // Name what happened. "Done" told the reader nothing, and it also
        // collided with the modal's own primary button, which is "Done" for a
        // success - leaving two identical labels on one screen.
        title,
        message: success,
        onPrimary: () => {
          closeModal();
          if (leaves) {
            safeGoBack(navigation, "ExpenseList");
          }
        },
      });
    } catch (error) {
      setModal({
        visible: true,
        type: 'error',
        title: 'Could not complete',
        message:
          error instanceof Error ? error.message : 'Something went wrong.',
        onPrimary: closeModal,
      });
    } finally {
      setBusy(false);
      setPrompt(null);
    }
  };

  const openEvidence = async (storagePath: string) => {
    try {
      const url = await getEvidenceDownloadUrl(storagePath);
      await Linking.openURL(url);
    } catch {
      setModal({
        visible: true,
        type: 'error',
        title: 'Could not open',
        message: 'That attachment could not be opened.',
        onPrimary: closeModal,
      });
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Expense" showBack onBack={() => safeGoBack(navigation, "FinanceAdmin")} />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.card}>
          <Text style={styles.title}>{expense.title}</Text>
          <Text style={styles.amount}>{formatCurrency(expense.amount)}</Text>
          <Text style={styles.meta}>
            {EXPENSE_CATEGORY_LABELS[expense.category]} · {expense.memberName}
            {expense.spentAt ? ` · spent ${formatDisplayDate(expense.spentAt)}` : ''}
          </Text>
          <Text style={styles.status}>
            {EXPENSE_STATUS_LABELS[expense.status]}
            {waitingOn ? ` · with ${waitingOn}` : ''}
          </Text>
          {expense.description ? (
            <Text style={styles.description}>{expense.description}</Text>
          ) : null}
        </View>

        {/* The no-receipt case is shown next to the amount, not buried. */}
        {!expense.hasPurchaseEvidence ? (
          <View style={styles.warning}>
            <Icon name="alert-triangle" size={16} color={colors.gold.default} />
            <View style={styles.warningBody}>
              <Text style={styles.warningTitle}>No receipt attached</Text>
              <Text style={styles.warningText}>
                {expense.noPurchaseEvidenceReason ??
                  'No reason was given for the missing receipt.'}
              </Text>
            </View>
          </View>
        ) : null}

        <Text style={styles.section}>EVIDENCE</Text>
        {expense.evidence.length === 0 ? (
          <Text style={styles.empty}>Nothing was attached.</Text>
        ) : (
          expense.evidence.map((item) => (
            <PressableScale
              key={item.storagePath}
              style={styles.row}
              onPress={() => openEvidence(item.storagePath)}
              accessibilityRole="button">
              <Icon
                name={item.kind === 'purchase' ? 'file-text' : 'message-square'}
                size={16}
                color={colors.text.secondary}
              />
              <Text style={styles.rowText} numberOfLines={1}>
                {item.kind === 'purchase' ? 'Receipt' : 'Instruction'} ·{' '}
                {item.fileName}
              </Text>
              <Icon name="external-link" size={14} color={colors.text.tertiary} />
            </PressableScale>
          ))
        )}

        <Text style={styles.section}>HISTORY</Text>
        {expense.approvals.length === 0 ? (
          <Text style={styles.empty}>No decisions yet.</Text>
        ) : (
          expense.approvals.map((entry, index) => (
            <View key={`${entry.step}-${entry.revision}-${index}`} style={styles.historyRow}>
              <Text style={styles.historyTitle}>
                {entry.title} · {entry.decision}
              </Text>
              <Text style={styles.historyMeta}>
                {entry.byName}
                {entry.at ? ` · ${formatDisplayDate(entry.at)}` : ''}
                {entry.revision > 0 ? ` · revision ${entry.revision}` : ''}
              </Text>
              {entry.reason ? (
                <Text style={styles.historyReason}>{entry.reason}</Text>
              ) : null}
            </View>
          ))
        )}

        {expense.hold ? (
          <View style={styles.warning}>
            <Icon name="pause-circle" size={16} color={colors.gold.default} />
            <View style={styles.warningBody}>
              <Text style={styles.warningTitle}>
                On hold by {expense.hold.byName}
              </Text>
              <Text style={styles.warningText}>{expense.hold.reason}</Text>
            </View>
          </View>
        ) : null}

        {expense.payment ? (
          <View style={styles.card}>
            <Text style={styles.section}>PAYMENT</Text>
            <Text style={styles.meta}>
              {expense.payment.method} · {expense.payment.reference}
            </Text>
            <Text style={styles.meta}>
              Paid by {expense.payment.paidByName}
              {expense.payment.paidAt
                ? ` on ${formatDisplayDate(expense.payment.paidAt)}`
                : ''}
            </Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          {canReviewExpense(expense, settings, uid) ? (
            <>
              <GoldButton
                label="Approve"
                onPress={() =>
                  act(
                    () => approveExpense(expense.id),
                    'Approval recorded',
                    'Your approval has been recorded and the claim has moved on.',
                    true,
                  )
                }
                loading={busy}
                fullWidth
              />
              <OutlineButton
                label="Reject"
                color={colors.status.error}
                onPress={() => setPrompt('reject')}
                fullWidth
              />
            </>
          ) : null}

          {canPayExpense(expense, settings, uid) ? (
            <GoldButton
              label="Record payment"
              onPress={() =>
                navigation.navigate('ExpensePayment', { requestId: expense.id })
              }
              fullWidth
            />
          ) : null}

          {canHoldExpense(expense, settings, uid) ? (
            <OutlineButton
              label="Put on hold"
              onPress={() => setPrompt('hold')}
              fullWidth
            />
          ) : null}

          {canReleaseExpense(expense, settings, uid) ? (
            <GoldButton
              label="Lift the hold"
              onPress={() =>
                act(
                  () => releaseExpense(expense.id),
                  'Hold lifted',
                  'The claim is back in the payment queue.',
                )
              }
              loading={busy}
              fullWidth
            />
          ) : null}

          {canResubmitExpense(expense, uid) ? (
            <GoldButton
              label="Correct and send again"
              onPress={() =>
                navigation.navigate('ExpenseForm', { requestId: expense.id })
              }
              fullWidth
            />
          ) : null}

          {canCancelExpense(expense, uid, admin) ? (
            <OutlineButton
              label="Cancel this claim"
              color={colors.status.error}
              onPress={() =>
                act(
                  () => cancelExpense(expense.id),
                  'Claim cancelled',
                  'The claim was cancelled.',
                  true,
                )
              }
              fullWidth
            />
          ) : null}
        </View>
      </ScrollView>

      <ReasonPromptModal
        visible={prompt !== null}
        title={prompt === 'hold' ? 'Put payment on hold' : 'Reject this claim'}
        message={
          prompt === 'hold'
            ? 'The approvals stay in place. Tell the claimant why it cannot be paid yet.'
            : 'Tell the claimant what to fix, so they can correct it and send it again.'
        }
        confirmLabel={prompt === 'hold' ? 'Put on hold' : 'Reject'}
        destructive
        submitting={busy}
        onCancel={() => setPrompt(null)}
        onConfirm={(reason) =>
          prompt === 'hold'
            ? act(
                () => holdExpense(expense.id, reason),
                'Payment on hold',
                'The payment is on hold and the claimant has been told why.',
              )
            : act(
                () => rejectExpense(expense.id, reason),
                'Claim rejected',
                'The claim was rejected and the claimant has been told why.',
                true,
              )
        }
      />

      {modal ? <FeedbackModal {...modal} /> : null}
    </SafeAreaView>
  );
};

// Clears the bottom tab bar so the last control is never tucked behind it.
const TAB_BAR_CLEARANCE = 120;

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg.secondary },
    body: { padding: spacing.lg, gap: spacing.sm, paddingBottom: TAB_BAR_CLEARANCE },
    card: {
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      gap: spacing.xs,
    },
    title: {
      fontSize: typography.size.lg,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.tracking.lg,
      color: colors.text.primary,
    },
    amount: {
      fontSize: typography.size.xxl,
      fontWeight: typography.weight.black,
      letterSpacing: typography.tracking.xxl,
      color: colors.text.primary,
    },
    meta: { fontSize: typography.size.sm, color: colors.text.secondary },
    status: {
      fontSize: typography.size.xs,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.trackingCaps,
      color: colors.gold.default,
    },
    description: {
      fontSize: typography.size.base,
      color: colors.text.secondary,
      lineHeight: 20,
      marginTop: spacing.xs,
    },
    section: {
      fontSize: typography.size.xs,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.trackingCaps,
      color: colors.text.secondary,
      marginTop: spacing.lg,
    },
    empty: { fontSize: typography.size.sm, color: colors.text.tertiary },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: 10,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
    },
    rowText: { flex: 1, fontSize: typography.size.sm, color: colors.text.secondary },
    historyRow: {
      padding: spacing.md,
      borderRadius: 10,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      gap: 2,
    },
    historyTitle: {
      fontSize: typography.size.base,
      fontWeight: typography.weight.semibold,
      color: colors.text.primary,
    },
    historyMeta: { fontSize: typography.size.xs, color: colors.text.tertiary },
    historyReason: {
      fontSize: typography.size.sm,
      color: colors.text.secondary,
      marginTop: spacing.xs,
    },
    warning: {
      flexDirection: 'row',
      gap: spacing.sm,
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: `${colors.gold.default}14`,
      borderWidth: 1,
      borderColor: `${colors.gold.default}40`,
    },
    warningBody: { flex: 1, gap: 2 },
    warningTitle: {
      fontSize: typography.size.base,
      fontWeight: typography.weight.bold,
      color: colors.text.primary,
    },
    warningText: {
      fontSize: typography.size.sm,
      color: colors.text.secondary,
      lineHeight: 18,
    },
    actions: { gap: spacing.sm, marginTop: spacing.xl },
  });

export default ExpenseDetailScreen;
