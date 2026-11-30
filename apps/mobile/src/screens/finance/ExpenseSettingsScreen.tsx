import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Avatar from '../../components/common/Avatar';
import FeedbackModal, {
  FeedbackModalProps,
} from '../../components/common/FeedbackModal';
import GoldButton from '../../components/common/GoldButton';
import Icon from '../../components/common/FeatherIcon';
import OutlineButton from '../../components/common/OutlineButton';
import PressableScale from '../../components/common/PressableScale';
import ScreenHeader from '../../components/common/ScreenHeader';
import { useExpenses } from '../../hooks/useExpenses';
import { useAuthStore } from '../../store/authStore';
import { useMembers } from '../../hooks/useMembers';
import { saveExpenseSettings } from '../../services/expenseService';
import {
  spacing,
  typography,
  useThemeColors,
  useThemedStyles,
  AppColors,
} from '../../theme';
import { getInitials } from '../../utils/getInitials';
import { safeGoBack } from '../../utils/navigation';

interface DraftStep {
  title: string;
  approverUids: string[];
}

const MAX_STEPS = 5;

/**
 * Admin configuration for the approval chain.
 *
 * The offices live here rather than on the Role union because associations
 * rotate them, usually yearly, and because "President" is an office, not a
 * permission level. See docs/EXPENSE_MODULE.md.
 */
const ExpenseSettingsScreen = ({ navigation }: any) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const { user } = useAuthStore();
  const { settings } = useExpenses(user?.uid ?? null, true);
  const { members } = useMembers({ enabled: true });

  const [enabled, setEnabled] = useState(false);
  const [steps, setSteps] = useState<DraftStep[]>([]);
  const [treasurerUids, setTreasurerUids] = useState<string[]>([]);
  const [skipSelf, setSkipSelf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState<number | 'treasurer' | null>(null);
  const [modal, setModal] = useState<FeedbackModalProps | null>(null);
  const closeModal = () => setModal(null);

  useEffect(() => {
    if (!settings) {
      return;
    }
    setEnabled(settings.enabled);
    setSteps(
      settings.approvalChain.map((step) => ({
        title: step.title,
        approverUids: step.approverUids,
      })),
    );
    setTreasurerUids(settings.treasurerUids);
    setSkipSelf(settings.selfApprovalPolicy === 'skip_step');
  }, [settings]);

  const nameFor = useMemo(() => {
    const index = new Map(members.map((member) => [member.uid, member.fullName]));
    return (uid: string) => index.get(uid) ?? uid;
  }, [members]);

  const toggleMember = (target: number | 'treasurer', uid: string) => {
    if (target === 'treasurer') {
      setTreasurerUids((current) =>
        current.includes(uid)
          ? current.filter((entry) => entry !== uid)
          : [...current, uid],
      );
      return;
    }
    setSteps((current) =>
      current.map((step, index) =>
        index === target
          ? {
              ...step,
              approverUids: step.approverUids.includes(uid)
                ? step.approverUids.filter((entry) => entry !== uid)
                : [...step.approverUids, uid],
            }
          : step,
      ),
    );
  };

  const selectedFor = (target: number | 'treasurer') =>
    target === 'treasurer' ? treasurerUids : (steps[target]?.approverUids ?? []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveExpenseSettings({
        enabled,
        approvalChain: steps.map((step) => ({
          title: step.title.trim() || 'Approver',
          approverUids: step.approverUids,
        })),
        treasurerUids,
        selfApprovalPolicy: skipSelf ? 'skip_step' : 'block',
      });
      setModal({
        visible: true,
        type: 'success',
        title: 'Saved',
        message: 'The expense settings have been updated.',
        onPrimary: closeModal,
      });
    } catch (error) {
      setModal({
        visible: true,
        type: 'error',
        title: 'Could not save',
        message:
          error instanceof Error ? error.message : 'Something went wrong.',
        onPrimary: closeModal,
      });
    } finally {
      setSaving(false);
    }
  };

  const incomplete =
    enabled &&
    (steps.length === 0 ||
      steps.some((step) => step.approverUids.length === 0) ||
      treasurerUids.length === 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Expense settings"
        showBack
        onBack={() => safeGoBack(navigation, "FinanceAdmin")}
      />
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Expenses are on</Text>
            <Text style={styles.hint}>
              Members can claim reimbursement for things they bought for the
              association.
            </Text>
          </View>
          <Switch value={enabled} onValueChange={setEnabled} />
        </View>

        <Text style={styles.section}>APPROVAL CHAIN</Text>
        <Text style={styles.hint}>
          Each claim goes to these offices in order. One, two or three steps —
          whatever your association uses.
        </Text>

        {steps.map((step, index) => (
          <View key={`step-${index}`} style={styles.card}>
            <Text style={styles.stepLabel}>STEP {index + 1}</Text>
            <TextInput
              style={styles.input}
              value={step.title}
              onChangeText={(value) =>
                setSteps((current) =>
                  current.map((entry, position) =>
                    position === index ? { ...entry, title: value } : entry,
                  ),
                )
              }
              placeholder="Committee Chairman"
              placeholderTextColor={colors.text.tertiary}
            />
            <Text style={styles.assigned}>
              {step.approverUids.length === 0
                ? 'Nobody assigned yet'
                : step.approverUids.map(nameFor).join(', ')}
            </Text>
            <View style={styles.cardActions}>
              <OutlineButton
                label={picking === index ? 'Done choosing' : 'Choose people'}
                size="sm"
                onPress={() => setPicking(picking === index ? null : index)}
              />
              <OutlineButton
                label="Remove step"
                size="sm"
                color={colors.status.error}
                onPress={() =>
                  setSteps((current) =>
                    current.filter((_entry, position) => position !== index),
                  )
                }
              />
            </View>
            {picking === index ? (
              <View style={styles.picker}>
                {members.map((member) => {
                  const selected = selectedFor(index).includes(member.uid);
                  return (
                    <PressableScale
                      key={member.uid}
                      style={[styles.memberRow, selected && styles.memberSelected]}
                      onPress={() => toggleMember(index, member.uid)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}>
                      <Avatar
                        initials={getInitials(member.fullName)}
                        photoURL={member.photoURL}
                        size={32}
                      />
                      <Text style={styles.memberName} numberOfLines={1}>
                        {member.fullName}
                      </Text>
                      {selected ? (
                        <Icon name="check" size={16} color={colors.gold.default} />
                      ) : null}
                    </PressableScale>
                  );
                })}
              </View>
            ) : null}
          </View>
        ))}

        {steps.length < MAX_STEPS ? (
          <OutlineButton
            label="Add a step"
            onPress={() =>
              setSteps((current) => [...current, { title: '', approverUids: [] }])
            }
            fullWidth
          />
        ) : null}

        <Text style={styles.section}>TREASURER</Text>
        <Text style={styles.hint}>
          Pays approved claims and records the payment.
        </Text>
        <View style={styles.card}>
          <Text style={styles.assigned}>
            {treasurerUids.length === 0
              ? 'Nobody assigned yet'
              : treasurerUids.map(nameFor).join(', ')}
          </Text>
          <OutlineButton
            label={picking === 'treasurer' ? 'Done choosing' : 'Choose people'}
            size="sm"
            onPress={() =>
              setPicking(picking === 'treasurer' ? null : 'treasurer')
            }
          />
          {picking === 'treasurer' ? (
            <View style={styles.picker}>
              {members.map((member) => {
                const selected = treasurerUids.includes(member.uid);
                return (
                  <PressableScale
                    key={member.uid}
                    style={[styles.memberRow, selected && styles.memberSelected]}
                    onPress={() => toggleMember('treasurer', member.uid)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}>
                    <Avatar
                      initials={getInitials(member.fullName)}
                      photoURL={member.photoURL}
                      size={32}
                    />
                    <Text style={styles.memberName} numberOfLines={1}>
                      {member.fullName}
                    </Text>
                    {selected ? (
                      <Icon name="check" size={16} color={colors.gold.default} />
                    ) : null}
                  </PressableScale>
                );
              })}
            </View>
          ) : null}
        </View>

        <Text style={styles.section}>WHEN THE CLAIMANT IS THE APPROVER</Text>
        <View style={styles.toggleRow}>
          <View style={styles.toggleText}>
            <Text style={styles.toggleTitle}>Skip that step</Text>
            <Text style={styles.hint}>
              Nobody can approve their own claim. Leave this off to stop such a
              claim instead, so a second approver has to be added.
            </Text>
          </View>
          <Switch value={skipSelf} onValueChange={setSkipSelf} />
        </View>

        {incomplete ? (
          <Text style={styles.warning}>
            Expenses are on, but the chain is not finished. Members will not be
            able to file a claim until every step has someone assigned and a
            treasurer is chosen.
          </Text>
        ) : null}

        <GoldButton
          label="Save settings"
          onPress={handleSave}
          loading={saving}
          fullWidth
        />
      </ScrollView>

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
    section: {
      fontSize: typography.size.xs,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.trackingCaps,
      color: colors.text.secondary,
      marginTop: spacing.lg,
    },
    hint: {
      fontSize: typography.size.sm,
      color: colors.text.tertiary,
      lineHeight: 18,
    },
    toggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
    },
    toggleText: { flex: 1, gap: 2 },
    toggleTitle: {
      fontSize: typography.size.md,
      fontWeight: typography.weight.semibold,
      color: colors.text.primary,
    },
    card: {
      padding: spacing.lg,
      borderRadius: 12,
      backgroundColor: colors.bg.card,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      gap: spacing.sm,
    },
    stepLabel: {
      fontSize: typography.size.xs,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.trackingCaps,
      color: colors.gold.default,
    },
    input: {
      minHeight: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      backgroundColor: colors.bg.tertiary,
      color: colors.text.primary,
      paddingHorizontal: spacing.md,
      fontSize: typography.size.md,
    },
    assigned: { fontSize: typography.size.sm, color: colors.text.secondary },
    cardActions: { flexDirection: 'row', gap: spacing.sm },
    picker: { gap: spacing.xs, marginTop: spacing.sm },
    memberRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      padding: spacing.sm,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border.subtle,
    },
    memberSelected: {
      borderColor: colors.gold.default,
      backgroundColor: `${colors.gold.default}18`,
    },
    memberName: { flex: 1, fontSize: typography.size.sm, color: colors.text.primary },
    warning: {
      fontSize: typography.size.sm,
      color: colors.gold.default,
      lineHeight: 18,
    },
  });

export default ExpenseSettingsScreen;
