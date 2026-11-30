import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import GoldButton from '../common/GoldButton';
import OutlineButton from '../common/OutlineButton';
import {
  spacing,
  typography,
  useThemeColors,
  useThemedStyles,
  AppColors,
} from '../../theme';

interface Props {
  visible: boolean;
  title: string;
  message: string;
  placeholder?: string;
  confirmLabel: string;
  destructive?: boolean;
  submitting?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

/**
 * A confirmation that collects a written reason.
 *
 * FeedbackModal deliberately has no text input - it is the app's "tell the
 * member something" surface. Rejecting an expense and holding a payment both
 * require a reason the claimant will read, so they need this instead of an
 * overloaded FeedbackModal.
 */
const ReasonPromptModal = ({
  visible,
  title,
  message,
  placeholder = 'Type your reason',
  confirmLabel,
  destructive,
  submitting,
  onCancel,
  onConfirm,
}: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const [reason, setReason] = useState('');

  // Clear between openings so a reason never leaks from one request to another.
  useEffect(() => {
    if (!visible) {
      setReason('');
    }
  }, [visible]);

  const trimmed = reason.trim();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <TextInput
            style={styles.input}
            value={reason}
            onChangeText={setReason}
            placeholder={placeholder}
            placeholderTextColor={colors.text.tertiary}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            autoFocus
          />
          <View style={styles.actions}>
            <OutlineButton label="Cancel" onPress={onCancel} fullWidth={false} />
            <View style={styles.confirm}>
              <GoldButton
                label={confirmLabel}
                onPress={() => onConfirm(trimmed)}
                disabled={!trimmed || submitting}
                loading={submitting}
                fullWidth
              />
            </View>
          </View>
          {destructive && !trimmed ? (
            <Text style={styles.hint}>A reason is required.</Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: AppColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
    },
    card: {
      width: '100%',
      maxWidth: 380,
      backgroundColor: colors.bg.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      padding: spacing.xxl,
      gap: spacing.md,
    },
    title: {
      fontSize: typography.size.lg,
      fontWeight: typography.weight.bold,
      letterSpacing: typography.tracking.lg,
      color: colors.text.primary,
    },
    message: {
      fontSize: typography.size.base,
      color: colors.text.secondary,
      lineHeight: 20,
    },
    input: {
      minHeight: 88,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border.subtle,
      backgroundColor: colors.bg.tertiary,
      color: colors.text.primary,
      padding: spacing.md,
      fontSize: typography.size.base,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
      alignItems: 'center',
    },
    confirm: { flex: 1 },
    hint: {
      fontSize: typography.size.sm,
      color: colors.text.tertiary,
    },
  });

export default ReasonPromptModal;
