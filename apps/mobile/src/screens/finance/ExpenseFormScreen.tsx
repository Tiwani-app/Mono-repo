import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import CalendarDateField from '../../components/common/CalendarDateField';
import ChipRow from '../../components/common/ChipRow';
import Icon from '../../components/common/FeatherIcon';
import FeedbackModal, {
  FeedbackModalProps,
} from '../../components/common/FeedbackModal';
import GoldButton from '../../components/common/GoldButton';
import KeyboardAwareScroll from '../../components/common/KeyboardAwareScroll';
import OutlineButton from '../../components/common/OutlineButton';
import ScreenHeader from '../../components/common/ScreenHeader';
import { useExpenses } from '../../hooks/useExpenses';
import { useAuthStore } from '../../store/authStore';
import {
  EvidenceUpload,
  submitExpense,
  uploadExpenseEvidence,
} from '../../services/expenseService';
import { ExpenseEvidencePayload } from '../../services/cloudFunctionsService';
import {
  spacing,
  typography,
  useThemeColors,
  useThemedStyles,
  AppColors,
} from '../../theme';
import {
  EXPENSE_CATEGORY_LABELS,
  EvidenceKind,
  ExpenseCategory,
} from '../../types/expense';
import { fromDateInput, toDateInput } from '../../utils/expenseDates';
import { pickResizedImage } from '../../utils/imagePicker';
import { safeGoBack } from '../../utils/navigation';

interface StagedEvidence extends ExpenseEvidencePayload {
  localUri: string;
}

const categoryOptions = (
  Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]
).map((value) => ({ label: EXPENSE_CATEGORY_LABELS[value], value }));

const ExpenseFormScreen = ({ navigation, route }: any) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const existingId: string | undefined = route?.params?.requestId;
  const { user } = useAuthStore();
  const { findExpense } = useExpenses(user?.uid ?? null, false);
  const existing = existingId ? findExpense(existingId) : null;

  const [title, setTitle] = useState(existing?.title ?? '');
  const [category, setCategory] = useState<ExpenseCategory>(
    existing?.category ?? 'other',
  );
  const [amount, setAmount] = useState(
    existing ? String(existing.amount) : '',
  );
  const [spentAt, setSpentAt] = useState<string>(toDateInput(existing?.spentAt ?? new Date()));
  const [description, setDescription] = useState(existing?.description ?? '');
  const [reason, setReason] = useState(existing?.noPurchaseEvidenceReason ?? '');
  const [staged, setStaged] = useState<StagedEvidence[]>([]);
  const [uploading, setUploading] = useState<EvidenceKind | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [modal, setModal] = useState<FeedbackModalProps | null>(null);
  const closeModal = () => setModal(null);

  const hasPurchase = staged.some((item) => item.kind === 'purchase');
  const parsedAmount = Number(amount);
  /**
   * What still stands between this claim and being submittable, in the
   * claimant's words.
   *
   * A disabled button that explains nothing reads as broken - someone fills
   * the form in, taps Submit, and nothing happens. The rules here are
   * deliberate (evidence is the whole basis of the claim), so they have to be
   * stated rather than merely enforced.
   */
  const missing: string[] = [];
  if (title.trim().length <= 1) {
    missing.push('what you bought');
  }
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    missing.push('how much it cost');
  }
  if (staged.length === 0) {
    missing.push(
      'at least one attachment — a receipt, or the message asking you to buy it',
    );
  } else if (!hasPurchase && !reason.trim()) {
    missing.push('a reason for the missing receipt');
  }

  const canSubmit = missing.length === 0 && !submitting && !uploading;

  const draftId = useMemo(
    () => existingId ?? `draft-${Date.now()}`,
    [existingId],
  );

  const attach = async (kind: EvidenceKind) => {
    const picked = await pickResizedImage(1600);
    if (!picked) {
      return;
    }
    setUploading(kind);
    try {
      const uploaded = await uploadExpenseEvidence(draftId, {
        kind,
        uri: picked.uri,
        name: `${kind}-${staged.length + 1}.jpg`,
        size: null,
        contentType: 'image/jpeg',
      } satisfies EvidenceUpload);
      setStaged((current) => [...current, { ...uploaded, localUri: picked.uri }]);
    } catch (error) {
      setModal({
        visible: true,
        type: 'error',
        title: 'Upload failed',
        message:
          error instanceof Error ? error.message : 'That attachment did not upload.',
        onPrimary: closeModal,
      });
    } finally {
      setUploading(null);
    }
  };

  const removeStaged = (storagePath: string) =>
    setStaged((current) =>
      current.filter((item) => item.storagePath !== storagePath),
    );

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      await submitExpense({
        requestId: existingId,
        title: title.trim(),
        category,
        amount: parsedAmount,
        spentAt: fromDateInput(spentAt),
        description: description.trim(),
        evidence: staged.map(({ localUri: _localUri, ...payload }) => payload),
        noPurchaseEvidenceReason: hasPurchase ? '' : reason.trim(),
      });
      setModal({
        visible: true,
        type: 'success',
        title: existing ? 'Expense resubmitted' : 'Expense submitted',
        message:
          'The approvers have been notified. You will hear back when it has been reviewed.',
        onPrimary: () => {
          closeModal();
          safeGoBack(navigation, "FinanceAdmin");
        },
      });
    } catch (error) {
      setModal({
        visible: true,
        type: 'error',
        title: 'Could not submit',
        message:
          error instanceof Error
            ? error.message
            : 'Something went wrong. Try again.',
        onPrimary: closeModal,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title={existing ? 'Correct expense' : 'Claim an expense'}
        showBack
        onBack={() => safeGoBack(navigation, "FinanceAdmin")}
      />
      <KeyboardAwareScroll contentStyle={styles.body}>
        <Text style={styles.label}>WHAT DID YOU BUY</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Chairs for the August meeting"
          placeholderTextColor={colors.text.tertiary}
        />

        <Text style={styles.label}>CATEGORY</Text>
        <ChipRow
          options={categoryOptions}
          selectedValue={category}
          onChange={setCategory}
        />

        <Text style={styles.label}>AMOUNT</Text>
        <TextInput
          style={styles.input}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor={colors.text.tertiary}
        />

        <CalendarDateField
          label="DATE SPENT"
          value={spentAt}
          onChange={setSpentAt}
        />

        <Text style={styles.label}>ANYTHING ELSE TO ADD</Text>
        <TextInput
          style={[styles.input, styles.multiline]}
          value={description}
          onChangeText={setDescription}
          placeholder="Optional"
          placeholderTextColor={colors.text.tertiary}
          multiline
          textAlignVertical="top"
        />

        {/*
          The purchase happened outside the app, so these attachments are the
          only thing the approvers can judge the claim on. The guidance sits
          above the fields, before anything is attached - not in a help page
          and not as an error after submit.
        */}
        <View style={styles.guidance}>
          <Text style={styles.guidanceTitle}>What to attach</Text>
          <Text style={styles.guidanceText}>
            A receipt, invoice or order confirmation for what you bought. If you
            also have the message or text asking you to buy it, add that too —
            it helps the approvers.
          </Text>
          <Text style={styles.guidanceText}>
            A receipt on its own is fine. If you have no receipt at all, attach
            whatever you do have and tell us why there is none.
          </Text>
        </View>

        <View style={styles.attachRow}>
          <OutlineButton
            label={uploading === 'purchase' ? 'Uploading…' : 'Add receipt'}
            onPress={() => attach('purchase')}
            disabled={Boolean(uploading)}
          />
          <OutlineButton
            label={uploading === 'instruction' ? 'Uploading…' : 'Add message'}
            onPress={() => attach('instruction')}
            disabled={Boolean(uploading)}
          />
        </View>

        {staged.map((item) => (
          <View key={item.storagePath} style={styles.attachment}>
            <Icon
              name={item.kind === 'purchase' ? 'file-text' : 'message-square'}
              size={16}
              color={colors.text.secondary}
            />
            <Text style={styles.attachmentName} numberOfLines={1}>
              {item.kind === 'purchase' ? 'Receipt' : 'Instruction'} ·{' '}
              {item.fileName}
            </Text>
            <OutlineButton
              label="Remove"
              size="sm"
              onPress={() => removeStaged(item.storagePath)}
              color={colors.status.error}
            />
          </View>
        ))}

        {staged.length > 0 && !hasPurchase ? (
          <View style={styles.reasonBlock}>
            <Text style={styles.reasonTitle}>No receipt attached</Text>
            <Text style={styles.guidanceText}>
              That is allowed. Tell the approvers why there is no receipt, so
              they can approve it with confidence.
            </Text>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={reason}
              onChangeText={setReason}
              placeholder="Paid cash at the market, no receipt given"
              placeholderTextColor={colors.text.tertiary}
              multiline
              textAlignVertical="top"
            />
          </View>
        ) : null}

        {missing.length > 0 ? (
          <View style={styles.missingBlock}>
            <Text style={styles.missingTitle}>Before you can submit</Text>
            {missing.map((item) => (
              <Text key={item} style={styles.missingItem}>
                {`\u2022  ${item}`}
              </Text>
            ))}
          </View>
        ) : null}

        <GoldButton
          label={existing ? 'Send it again' : 'Submit claim'}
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
    guidance: {
      marginTop: spacing.lg,
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: `${colors.status.info}14`,
      borderWidth: 1,
      borderColor: `${colors.status.info}40`,
      gap: spacing.sm,
    },
    guidanceTitle: {
      fontSize: typography.size.md,
      fontWeight: typography.weight.bold,
      color: colors.text.primary,
    },
    guidanceText: {
      fontSize: typography.size.base,
      color: colors.text.secondary,
      lineHeight: 20,
    },
    attachRow: { flexDirection: 'row', gap: spacing.sm },
    attachment: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: 10,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
    },
    attachmentName: {
      flex: 1,
      fontSize: typography.size.sm,
      color: colors.text.secondary,
    },
    missingBlock: {
      gap: spacing.xs,
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: `${colors.gold.default}14`,
      borderWidth: 1,
      borderColor: `${colors.gold.default}40`,
    },
    missingTitle: {
      fontSize: typography.size.base,
      fontWeight: typography.weight.bold,
      color: colors.text.primary,
    },
    missingItem: {
      fontSize: typography.size.sm,
      color: colors.text.secondary,
      lineHeight: 20,
    },
    reasonBlock: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: `${colors.gold.default}14`,
      borderWidth: 1,
      borderColor: `${colors.gold.default}40`,
    },
    reasonTitle: {
      fontSize: typography.size.md,
      fontWeight: typography.weight.bold,
      color: colors.text.primary,
    },
  });

export default ExpenseFormScreen;
