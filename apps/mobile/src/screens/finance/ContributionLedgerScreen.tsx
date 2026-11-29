import { addMonths } from "date-fns/addMonths";
import { endOfMonth } from "date-fns/endOfMonth";
import { format } from "date-fns/format";
import { isWithinInterval } from "date-fns/isWithinInterval";
import { startOfMonth } from "date-fns/startOfMonth";
import React, { useMemo, useState } from "react";
import {
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import EmptyState from "../../components/common/EmptyState";
import FeedbackModal from "../../components/common/FeedbackModal";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import ScreenHeader from "../../components/common/ScreenHeader";
import ContributionLedgerRow from "../../components/finance/ContributionLedgerRow";
import { useContributionReversal } from "../../hooks/useContributionReversal";
import { useContributions } from "../../hooks/useContributions";
import { useMembers } from "../../hooks/useMembers";
import { useAuthStore } from "../../store/authStore";
import {spacing, typography, useThemedStyles, AppColors} from '../../theme';
import { ContributionEntry } from "../../types/contributions";
import { User } from "../../types/user";
import { getContributionTotals } from "../../utils/contributionTotals";
import { formatCurrency } from "../../utils/formatCurrency";
import { safeGoBack } from "../../utils/navigation";
import { isAdmin } from "../../utils/roleGuard";

type ContributionSectionRow = {
  entry: ContributionEntry;
  member?: User;
};

type ContributionSection = {
  data: ContributionSectionRow[];
  title: string;
};

type LedgerMonth = {
  date: Date;
  key: string;
};

// Matches ChargeLedgerScreen so both ledgers offer the same period range.
const LEDGER_START_MONTH = startOfMonth(new Date(2026, 5, 1));

const monthKey = (date: Date) => format(startOfMonth(date), "yyyy-MM");

const monthLabel = (date: Date) => format(date, "MMMM yyyy");

const entryMonthDate = (entry: ContributionEntry) =>
  entry.paidAt ?? entry.createdAt;

const monthsBetween = (start: Date, end: Date) => {
  const months: LedgerMonth[] = [];
  let cursor = startOfMonth(start);
  const finalMonth = startOfMonth(end);

  while (cursor.getTime() <= finalMonth.getTime()) {
    months.push({ date: cursor, key: monthKey(cursor) });
    cursor = addMonths(cursor, 1);
  }

  return months;
};

const ContributionLedgerScreen = ({ navigation }: any) => {
  const styles = useThemedStyles(createStyles);

  const { user } = useAuthStore();
  const admin = isAdmin(user);
  const {
    entries,
    error: contributionsError,
    loading: contributionsLoading,
  } = useContributions(undefined, admin);
  const {
    error: membersError,
    loading: membersLoading,
    members,
  } = useMembers({ enabled: admin });
  const {
    modal: reversalModal,
    requestReversal,
    reversingEntryId,
  } = useContributionReversal();

  const memberById = useMemo(
    () => new Map(members.map((member) => [member.uid, member])),
    [members],
  );

  const contributionEntries = useMemo(
    () =>
      entries
        .filter((entry) => entry.type === "contribution")
        .sort(
          (left, right) =>
            (entryMonthDate(right)?.getTime() ?? 0) -
            (entryMonthDate(left)?.getTime() ?? 0),
        ),
    [entries],
  );

  const payoutEntries = useMemo(
    () =>
      entries
        .filter((entry) => entry.type === "payout")
        .sort(
          (left, right) =>
            (entryMonthDate(right)?.getTime() ?? 0) -
            (entryMonthDate(left)?.getTime() ?? 0),
        ),
    [entries],
  );

  const monthOptions = useMemo<LedgerMonth[]>(() => {
    const entryDates = entries
      .map(entryMonthDate)
      .filter((date): date is Date => Boolean(date));
    const currentMonth = startOfMonth(new Date());
    const latestMonth = entryDates.reduce(
      (latest, date) => (date.getTime() > latest.getTime() ? date : latest),
      currentMonth,
    );

    return monthsBetween(LEDGER_START_MONTH, latestMonth);
  }, [entries]);

  const [selectedMonthKey, setSelectedMonthKey] = useState(() =>
    monthKey(new Date()),
  );

  const selectedMonth =
    monthOptions.find((month) => month.key === selectedMonthKey) ??
    monthOptions[0] ?? {
      date: startOfMonth(new Date()),
      key: monthKey(new Date()),
    };
  const [selectedYear, setSelectedYear] = useState(() =>
    selectedMonth.date.getFullYear(),
  );
  const yearOptions = useMemo(
    () =>
      Array.from(
        new Set(monthOptions.map((month) => month.date.getFullYear())),
      ).sort((left, right) => right - left),
    [monthOptions],
  );
  const lowerBoundMonth = monthOptions[0]?.date ?? LEDGER_START_MONTH;
  const upperBoundMonth =
    monthOptions[monthOptions.length - 1]?.date ?? selectedMonth.date;
  const monthWindow = [-1, 0, 1].map((offset) => {
    const date = addMonths(selectedMonth.date, offset);
    return {
      date,
      key: monthKey(date),
      isSelected: offset === 0,
      inRange:
        date.getTime() >= lowerBoundMonth.getTime() &&
        date.getTime() <= upperBoundMonth.getTime(),
    };
  });

  const selectYear = (year: number) => {
    setSelectedYear(year);
    const latestMonthForYear = monthOptions
      .filter((month) => month.date.getFullYear() === year)
      .sort((left, right) => right.date.getTime() - left.date.getTime())[0];
    if (latestMonthForYear) {
      setSelectedMonthKey(latestMonthForYear.key);
    }
  };

  const selectMonth = (month: LedgerMonth) => {
    setSelectedYear(month.date.getFullYear());
    setSelectedMonthKey(month.key);
  };

  const selectedMonthRange = {
    end: endOfMonth(selectedMonth.date),
    start: startOfMonth(selectedMonth.date),
  };
  const inSelectedMonth = (entry: ContributionEntry) => {
    const date = entryMonthDate(entry);
    return Boolean(date && isWithinInterval(date, selectedMonthRange));
  };
  const monthContributions = contributionEntries.filter(inSelectedMonth);
  const monthPayouts = payoutEntries.filter(inSelectedMonth);

  // Totals exclude reversed entries, matching the pool documents the backend
  // maintains — see getContributionTotals.
  const monthTotals = getContributionTotals([
    ...monthContributions,
    ...monthPayouts,
  ]);
  const allTimeTotals = getContributionTotals(entries);

  const sections: ContributionSection[] = [
    {
      data: monthContributions.map((entry) => ({
        entry,
        member: memberById.get(entry.uid),
      })),
      title: "CONTRIBUTIONS RECEIVED",
    },
    {
      data: monthPayouts.map((entry) => ({
        entry,
        member: memberById.get(entry.uid),
      })),
      title: "WITHDRAWALS PAID OUT",
    },
  ].filter((section) => section.data.length > 0);

  if (!admin) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScreenHeader
          title="Contribution Ledger"
          showBack
          onBack={() => safeGoBack(navigation, "FinanceAdmin")}
        />
        <EmptyState
          icon="!"
          title="Admin only"
          message="Only admins can review the full contribution ledger."
        />
      </SafeAreaView>
    );
  }

  if (contributionsLoading || membersLoading) {
    return <LoadingSpinner />;
  }

  if (contributionsError || membersError) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScreenHeader
          title="Contribution Ledger"
          showBack
          onBack={() => safeGoBack(navigation, "FinanceAdmin")}
        />
        <EmptyState
          icon="!"
          title="Ledger unavailable"
          message={contributionsError ?? membersError ?? "Please try again."}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader
        title="Contribution Ledger"
        showBack
        onBack={() => safeGoBack(navigation, "FinanceAdmin")}
      />
      <SectionList<ContributionSectionRow, ContributionSection>
        sections={sections}
        keyExtractor={(item) => item.entry.id}
        contentContainerStyle={styles.content}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          <View style={styles.headerStack}>
            <View style={styles.monthSelectorCard}>
              <Text style={styles.selectorLabel}>LEDGER PERIOD</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.yearChips}
              >
                {yearOptions.map((year) => {
                  const selected = year === selectedYear;
                  return (
                    <TouchableOpacity
                      key={year}
                      activeOpacity={0.84}
                      onPress={() => selectYear(year)}
                      style={[styles.yearChip, selected && styles.yearChipActive]}
                    >
                      <Text
                        style={[
                          styles.yearChipText,
                          selected && styles.yearChipTextActive,
                        ]}
                      >
                        {year}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <View style={styles.monthGrid}>
                {monthWindow.map((month) => {
                  const disabled = !month.isSelected && !month.inRange;
                  return (
                    <TouchableOpacity
                      key={month.key}
                      activeOpacity={0.84}
                      disabled={disabled}
                      onPress={() =>
                        selectMonth({ date: month.date, key: month.key })
                      }
                      style={[
                        styles.monthChip,
                        month.isSelected && styles.monthChipActive,
                        disabled && styles.monthChipDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.monthChipText,
                          month.isSelected && styles.monthChipTextActive,
                        ]}
                      >
                        {format(month.date, "MMM")}
                      </Text>
                      <Text
                        style={[
                          styles.monthChipMeta,
                          month.isSelected && styles.monthChipMetaActive,
                        ]}
                      >
                        {format(month.date, "yyyy")}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <View style={styles.summaryCard}>
              <View>
                <Text style={styles.summaryTitle}>
                  {monthLabel(selectedMonth.date)} contributions
                </Text>
                <Text style={styles.summaryMeta}>
                  Contributions received and withdrawals paid out this month.
                </Text>
              </View>
              <View style={styles.summaryGrid}>
                <SummaryTile
                  label="Contributed"
                  value={monthTotals.totalContributed}
                />
                <SummaryTile
                  label="Withdrawn"
                  value={monthTotals.totalWithdrawn}
                />
                <SummaryTile label="Net" value={monthTotals.available} />
              </View>
            </View>
            <View style={styles.summaryCard}>
              <View>
                <Text style={styles.summaryTitle}>All contributions</Text>
                <Text style={styles.summaryMeta}>
                  Total contributed, withdrawn, and available across every pool.
                </Text>
              </View>
              <View style={styles.summaryGrid}>
                <SummaryTile
                  label="Contributed"
                  value={allTimeTotals.totalContributed}
                />
                <SummaryTile
                  label="Withdrawn"
                  value={allTimeTotals.totalWithdrawn}
                />
                <SummaryTile label="Available" value={allTimeTotals.available} />
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            icon="!"
            title={`No ${monthLabel(selectedMonth.date)} entries`}
            message="Contributions received and withdrawals paid for the selected month will appear here."
          />
        }
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionLabel}>{section.title}</Text>
        )}
        renderItem={({ item }) => (
          <ContributionLedgerRow
            entry={item.entry}
            subtitle={item.member?.fullName}
            onReverse={requestReversal}
            reversing={reversingEntryId === item.entry.id}
          />
        )}
      />
      {reversalModal && <FeedbackModal {...reversalModal} />}
    </SafeAreaView>
  );
};

const SummaryTile = ({ label, value }: { label: string; value: number }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.summaryTile}>
      <Text style={styles.summaryValue}>{formatCurrency(value)}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg.secondary },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.sm },
  headerStack: { gap: spacing.lg },
  monthSelectorCard: {
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  selectorLabel: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.black,
    letterSpacing: 2,
    color: colors.text.secondary,
  },
  yearChips: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  yearChip: {
    minWidth: 92,
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    borderRadius: 999,
    backgroundColor: colors.bg.card,
  },
  yearChipActive: {
    borderColor: colors.gold.default,
    backgroundColor: `${colors.gold.default}22`,
  },
  yearChipText: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
    color: colors.text.secondary,
  },
  yearChipTextActive: {
    color: colors.gold.default,
  },
  monthGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  monthChip: {
    flexBasis: "31%",
    flexGrow: 1,
    gap: spacing.xs,
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    borderRadius: 8,
    backgroundColor: colors.bg.card,
  },
  monthChipActive: {
    borderColor: colors.gold.default,
    backgroundColor: colors.gold.default,
  },
  monthChipDisabled: {
    opacity: 0.4,
  },
  monthChipText: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.bold,
    color: colors.text.secondary,
  },
  monthChipTextActive: {
    color: colors.text.onGold,
  },
  monthChipMeta: {
    fontSize: typography.size.xs,
    color: colors.text.tertiary,
  },
  monthChipMetaActive: {
    color: colors.text.onGold,
  },
  summaryCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.card,
  },
  summaryTitle: {
    fontSize: typography.size.xl,
    fontWeight: typography.weight.black,
    color: colors.text.primary,
  },
  summaryMeta: {
    marginTop: spacing.xs,
    fontSize: typography.size.sm,
    color: colors.text.secondary,
  },
  summaryGrid: { flexDirection: "row", gap: spacing.sm },
  summaryTile: {
    flex: 1,
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: 8,
    backgroundColor: colors.bg.elevated,
  },
  summaryValue: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.black,
    color: colors.text.primary,
  },
  summaryLabel: {
    fontSize: typography.size.xs,
    color: colors.text.secondary,
  },
  sectionLabel: {
    marginTop: spacing.lg,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.black,
    letterSpacing: 2,
    color: colors.text.secondary,
  },
});

export default ContributionLedgerScreen;
