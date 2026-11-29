import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Icon from "../common/FeatherIcon";
import Badge from "../common/Badge";
import {spacing, typography, useThemeColors, useThemedStyles, AppColors} from '../../theme';
import { ContributionEntry } from "../../types/contributions";
import { isReversibleContribution } from "../../utils/contributionTotals";
import { formatCurrency } from "../../utils/formatCurrency";
import { formatDisplayDate } from "../../utils/formatDate";
import {
  getRefundArrivalLabel,
  getRefundChannel,
} from "../../utils/refundArrival";

interface Props {
  entry: ContributionEntry;
  /** Extra line under the label — the member's name on org-wide ledgers. */
  subtitle?: string;
  /** Provided only where the viewer may reverse, matching LedgerRow. */
  onReverse?: (entry: ContributionEntry) => void;
  reversing?: boolean;
}

const ContributionLedgerRow = ({
  entry,
  onReverse,
  reversing = false,
  subtitle,
}: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);

  const isContribution = entry.type === "contribution";
  const isReversed = Boolean(entry.reversedAt);
  const date = entry.paidAt ?? entry.createdAt;
  const canReverse = Boolean(onReverse) && isReversibleContribution(entry);
  const refundLabel = getRefundArrivalLabel(
    entry.reversedAt,
    getRefundChannel(entry),
  );

  return (
    <View style={[styles.row, isReversed && styles.reversedRow]}>
      <View
        style={[
          styles.iconBox,
          isReversed
            ? styles.reversedIcon
            : isContribution
              ? styles.inIcon
              : styles.outIcon,
        ]}
      >
        <Icon
          name={
            isReversed
              ? "rotate-ccw"
              : isContribution
                ? "arrow-down-left"
                : "arrow-up-right"
          }
          size={16}
          color={
            isReversed
              ? colors.text.secondary
              : isContribution
                ? colors.status.success
                : colors.gold.default
          }
        />
      </View>
      <View style={styles.content}>
        <Text style={[styles.label, isReversed && styles.mutedText]}>
          {entry.label}
        </Text>
        {subtitle ? (
          <Text style={styles.date} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        <Text style={styles.date}>
          {date ? formatDisplayDate(date) : "No date"}
        </Text>
        {refundLabel ? (
          <Text style={styles.refundNote}>{refundLabel}</Text>
        ) : null}
      </View>
      <View style={styles.trailing}>
        <Text
          style={[
            styles.amount,
            isContribution && !isReversed && styles.contributionAmount,
            isReversed && styles.reversedAmount,
          ]}
        >
          {isContribution ? "+" : "-"}
          {formatCurrency(entry.amount)}
        </Text>
        <Badge
          label={
            isReversed
              ? "REVERSED"
              : isContribution
                ? "CONTRIBUTED"
                : "WITHDRAWN"
          }
          color={
            isReversed
              ? colors.status.error
              : isContribution
                ? colors.status.success
                : colors.text.secondary
          }
        />
      </View>
      {canReverse && (
        <TouchableOpacity
          style={styles.reverseButton}
          onPress={() => onReverse?.(entry)}
          activeOpacity={0.8}
          disabled={reversing}
          accessibilityRole="button"
          accessibilityLabel={`Reverse ${entry.label} contribution of ${formatCurrency(entry.amount)}`}
        >
          {reversing ? (
            <ActivityIndicator size="small" color={colors.status.error} />
          ) : (
            <Icon name="rotate-ccw" size={16} color={colors.status.error} />
          )}
        </TouchableOpacity>
      )}
    </View>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  row: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.bg.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.subtle,
  },
  reversedRow: { opacity: 0.72 },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  inIcon: { backgroundColor: `${colors.status.success}18` },
  outIcon: { backgroundColor: `${colors.gold.default}18` },
  reversedIcon: { backgroundColor: `${colors.text.secondary}18` },
  content: { flex: 1, gap: spacing.xs },
  label: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold,
    color: colors.text.primary,
  },
  mutedText: { color: colors.text.secondary },
  date: { fontSize: typography.size.sm, color: colors.text.secondary },
  refundNote: { fontSize: typography.size.xs, color: colors.gold.default },
  trailing: { alignItems: "flex-end", gap: spacing.xs },
  // Matches LedgerRow's reverse control so dues and contributions read alike.
  reverseButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: `${colors.status.error}14`,
  },
  amount: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.bold,
    color: colors.text.primary,
  },
  contributionAmount: { color: colors.status.success },
  reversedAmount: {
    color: colors.text.secondary,
    textDecorationLine: "line-through",
  },
});

export default React.memo(ContributionLedgerRow);
