import React, { useMemo, useState } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Avatar from "../../components/common/Avatar";
import Badge from "../../components/common/Badge";
import EmptyState from "../../components/common/EmptyState";
import FeedbackModal, { FeedbackModalProps } from "../../components/common/FeedbackModal";
import BreakdownSheet from "../../components/common/BreakdownSheet";
import Icon from "../../components/common/FeatherIcon";
import GoldButton from "../../components/common/GoldButton";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import OutlineButton from "../../components/common/OutlineButton";
import SyncStatusBanner from "../../components/common/SyncStatusBanner";
import ContributionLedgerRow from "../../components/finance/ContributionLedgerRow";
import ContributionPoolCard from "../../components/finance/ContributionPoolCard";
import { useContributionReversal } from "../../hooks/useContributionReversal";
import { useContributions } from "../../hooks/useContributions";
import { useMembers } from "../../hooks/useMembers";
import { closeContributionPool } from "../../services/contributionsService";
import { ContributionPool } from "../../types/contributions";
import {spacing, typography, useThemeColors, useThemedStyles, AppColors} from '../../theme';
import {
  getContributionTotals,
  isLiveContributionEntry,
  getMemberContributionAvailable,
} from "../../utils/contributionTotals";
import { formatCurrency } from "../../utils/formatCurrency";
import { formatDisplayDate } from "../../utils/formatDate";
import { getInitials } from "../../utils/getInitials";

interface Props {
  navigation: any;
}

const ContributionsAdminPanel = ({ navigation }: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);

  const {
    activePool,
    entries,
    error,
    lastSyncedAt,
    loading,
    pools,
    syncState,
    withdrawRequests,
  } = useContributions(undefined, true);
  const { members, error: membersError, loading: membersLoading } = useMembers({
    enabled: true,
  });
  const [memberSearch, setMemberSearch] = useState("");
  const [closingPoolId, setClosingPoolId] = useState<string | null>(null);
  const [breakdownMetric, setBreakdownMetric] = useState<
    "contributed" | "withdrawn" | "available" | null
  >(null);
  const [breakdownUid, setBreakdownUid] = useState<string | null>(null);
  const openBreakdown = (
    metric: "contributed" | "withdrawn" | "available",
  ) => {
    setBreakdownUid(null);
    setBreakdownMetric(metric);
  };
  const closeBreakdown = () => {
    setBreakdownUid(null);
    setBreakdownMetric(null);
  };
  const [modal, setModal] = useState<FeedbackModalProps | null>(null);
  // Reversal owns its own modal (see useContributionReversal) so the two
  // flows cannot clobber each other's state.
  const {
    modal: reversalModal,
    requestReversal,
    reversingEntryId,
  } = useContributionReversal();

  const closeModal = () => setModal(null);

  const pendingRequests = useMemo(
    () =>
      withdrawRequests.filter(
        (request) =>
          request.status === "pending" || request.status === "approved",
      ),
    [withdrawRequests],
  );

  const totals = useMemo(() => getContributionTotals(entries), [entries]);
  // Reversed entries stay in this list. Money moved and then moved back, and
  // hiding the correction made a reversal look like the record had been
  // deleted — the row shows REVERSED instead.
  const recentContributions = useMemo(
    () =>
      [...entries]
        .sort(
          (left, right) =>
            ((right.paidAt ?? right.createdAt)?.getTime() ?? 0) -
            ((left.paidAt ?? left.createdAt)?.getTime() ?? 0),
        )
        .slice(0, 4),
    [entries],
  );

  const handleClosePool = (pool: ContributionPool) => {
    if (closingPoolId) {
      return;
    }
    setModal({
      visible: true,
      type: "warning",
      title: "Close contribution pool",
      message: `Close "${pool.name}"? Members will no longer be able to contribute or request withdrawals.`,
      primaryLabel: "Close",
      onPrimary: async () => {
        closeModal();
        try {
          setClosingPoolId(pool.id);
          await closeContributionPool(pool.id);
        } catch (closeError) {
          setModal({ visible: true, type: "error", title: "Pool not closed", message: closeError instanceof Error ? closeError.message : "Please try again.", onPrimary: closeModal });
        } finally {
          setClosingPoolId(null);
        }
      },
      secondaryLabel: "Cancel",
      onSecondary: closeModal,
    });
  };

  if (loading || membersLoading) {
    return <LoadingSpinner />;
  }

  if (error || membersError) {
    return (
      <EmptyState
        icon="!"
        title="Contributions unavailable"
        message={error ?? membersError ?? "Please try again."}
      />
    );
  }

  const searchQuery = memberSearch.trim().toLowerCase();
  const filteredMembers = searchQuery
    ? members.filter((member) =>
        `${member.fullName} ${member.email} ${member.phone}`
          .toLowerCase()
          .includes(searchQuery),
      )
    : members;

  const metricTitle =
    breakdownMetric === "contributed"
      ? "Contributed"
      : breakdownMetric === "withdrawn"
        ? "Withdrawn"
        : "Pool balance";
  const memberNameByUid = new Map(
    members.map((member) => [member.uid, member.fullName]),
  );
  const resolveMemberName = (uid: string) =>
    memberNameByUid.get(uid) ?? `Former member · ${uid.slice(0, 4)}`;
  const personBreakdown = breakdownMetric
    ? Array.from(
        entries
          .filter(isLiveContributionEntry)
          .reduce((totalsByUid, entry) => {
            const current = totalsByUid.get(entry.uid) ?? {
              contributed: 0,
              withdrawn: 0,
            };
            if (entry.type === "contribution") {
              current.contributed += entry.amount;
            } else if (entry.type === "payout") {
              current.withdrawn += entry.amount;
            }
            totalsByUid.set(entry.uid, current);
            return totalsByUid;
          }, new Map<string, { contributed: number; withdrawn: number }>())
          .entries(),
      )
        .map(([uid, memberTotals]) => ({
          uid,
          amount:
            breakdownMetric === "contributed"
              ? memberTotals.contributed
              : breakdownMetric === "withdrawn"
                ? memberTotals.withdrawn
                : memberTotals.contributed - memberTotals.withdrawn,
        }))
        .filter((row) => row.amount > 0)
        .sort((left, right) => right.amount - left.amount)
    : [];
  const breakdownTotal =
    breakdownMetric === "contributed"
      ? totals.totalContributed
      : breakdownMetric === "withdrawn"
        ? totals.totalWithdrawn
        : totals.available;
  const entryBreakdown =
    breakdownMetric && breakdownUid
      ? entries
          .filter((entry) => {
            if (entry.uid !== breakdownUid) {
              return false;
            }
            if (breakdownMetric === "contributed") {
              return entry.type === "contribution";
            }
            if (breakdownMetric === "withdrawn") {
              return entry.type === "payout";
            }
            return true;
          })
          .map((entry) => ({
            id: entry.id,
            label: entry.label,
            date: entry.paidAt ?? entry.createdAt,
            kind: entry.type,
            provider: entry.provider,
            reversedAt: entry.reversedAt ?? null,
            amount:
              breakdownMetric === "available" && entry.type === "payout"
                ? -entry.amount
                : entry.amount,
          }))
          .sort((left, right) => Math.abs(right.amount) - Math.abs(left.amount))
      : [];
  const entryBreakdownTotal = entryBreakdown.reduce(
    (sum, entry) => sum + entry.amount,
    0,
  );

  const list = (
    <FlatList
      data={filteredMembers}
      keyExtractor={(item) => item.uid}
      initialNumToRender={12}
      windowSize={7}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <>
          <SyncStatusBanner state={syncState} lastSyncedAt={lastSyncedAt} />
          <View style={styles.heroCard}>
            <TouchableOpacity
              style={styles.heroMain}
              activeOpacity={0.85}
              onPress={() => openBreakdown("available")}
            >
              <Text style={styles.heroLabel}>Pool balance</Text>
              <Text style={styles.heroValue}>
                {formatCurrency(totals.available)}
              </Text>
            </TouchableOpacity>
            <View style={styles.heroDivider} />
            <View style={styles.heroSplitRow}>
              <TouchableOpacity
                style={styles.heroStat}
                activeOpacity={0.85}
                onPress={() => openBreakdown("contributed")}
              >
                <Text style={styles.heroStatLabel}>Contributed</Text>
                <Text style={styles.heroStatValue}>
                  {formatCurrency(totals.totalContributed)}
                </Text>
              </TouchableOpacity>
              <View style={styles.heroStatDivider} />
              <TouchableOpacity
                style={styles.heroStat}
                activeOpacity={0.85}
                onPress={() => openBreakdown("withdrawn")}
              >
                <Text style={styles.heroStatLabel}>Withdrawn</Text>
                <Text style={styles.heroStatValue}>
                  {formatCurrency(totals.totalWithdrawn)}
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.heroHint}>
              Tap any figure for a breakdown by member
            </Text>
          </View>
          <View style={styles.actionGrid}>
            <GoldButton
              label="Record Contribution"
              onPress={() => navigation.navigate("RecordContribution")}
              disabled={!activePool}
            />
            <OutlineButton
              label="New Pool"
              onPress={() => navigation.navigate("ContributionPoolForm")}
            />
            <OutlineButton
              label="Reports"
              onPress={() =>
                navigation.navigate("Reports", {
                  presetType: "contributions",
                })
              }
            />
          </View>
          <TouchableOpacity
            activeOpacity={0.84}
            onPress={() => navigation.navigate("WithdrawRequests")}
            style={styles.requestsButton}
          >
            <View style={styles.requestsCopy}>
              <Text style={styles.requestsTitle}>Withdraw Requests</Text>
              <Text style={styles.requestsMeta}>
                Review, approve, and record payouts.
              </Text>
            </View>
            <Badge
              label={
                pendingRequests.length > 0
                  ? `${pendingRequests.length} OPEN`
                  : "OPEN"
              }
              color={
                pendingRequests.length > 0
                  ? colors.status.error
                  : colors.gold.default
              }
            />
          </TouchableOpacity>
          <View style={styles.recentHeader}>
            <Text style={[styles.sectionLabel, styles.sectionLabelFlush]}>
              RECENT CONTRIBUTIONS
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.navigate("ContributionLedger")}
            >
              <Text style={styles.viewAllLink}>View all</Text>
            </TouchableOpacity>
          </View>
          {recentContributions.length > 0 ? (
            <View style={styles.recentList}>
              {recentContributions.map((entry) => (
                <ContributionLedgerRow
                  key={entry.id}
                  entry={entry}
                  subtitle={resolveMemberName(entry.uid)}
                  onReverse={requestReversal}
                  reversing={reversingEntryId === entry.id}
                />
              ))}
            </View>
          ) : (
            <Text style={styles.recentEmpty}>No contributions yet.</Text>
          )}
          <Text style={[styles.sectionLabel, { marginBottom: spacing.sm }]}>
            CONTRIBUTION POOLS
          </Text>
          {pools.length === 0 ? (
            <EmptyState
              icon="💰"
              title="No contribution pools"
              message="Create a pool to start recording ajó contributions."
            />
          ) : (
            <View style={styles.poolList}>
              {pools.map((pool) => (
                <ContributionPoolCard
                  key={pool.id}
                  pool={pool}
                  onClose={
                    pool.status === "active" ? handleClosePool : undefined
                  }
                  onPress={() =>
                    navigation.navigate("ContributionPoolMembers", {
                      poolId: pool.id,
                    })
                  }
                />
              ))}
            </View>
          )}
          <Text style={styles.sectionLabel}>MEMBER BALANCES</Text>
          <TextInput
            value={memberSearch}
            onChangeText={setMemberSearch}
            placeholder="Search name, email, or phone"
            placeholderTextColor={colors.text.tertiary}
            style={styles.memberSearch}
            autoCorrect={false}
          />
        </>
      }
      renderItem={({ item }) => {
        const available = getMemberContributionAvailable(
          entries,
          withdrawRequests,
          item.uid,
          activePool?.id,
        );
        return (
          <TouchableOpacity
            style={styles.memberRow}
            onPress={() =>
              navigation.navigate("MyContributions", { memberId: item.uid })
            }
            activeOpacity={0.8}
          >
            <Avatar
              initials={getInitials(item.fullName)}
              photoURL={item.photoURL}
            />
            <View style={styles.memberContent}>
              <Text style={styles.memberName}>{item.fullName}</Text>
              <Text style={styles.memberMeta}>
                Available {formatCurrency(available)}
              </Text>
            </View>
            <Badge
              label={formatCurrency(available)}
              color={
                available > 0 ? colors.status.success : colors.text.secondary
              }
            />
          </TouchableOpacity>
        );
      }}
      ListEmptyComponent={
        <EmptyState
          icon="🔍"
          title={memberSearch ? "No results" : "No members"}
          message={
            memberSearch
              ? "No members match your search."
              : "Members will appear here once they are added."
          }
        />
      }
    />
  );

  return (
    <>
      {reversalModal && <FeedbackModal {...reversalModal} />}
      {modal && (
        <FeedbackModal {...modal} />
      )}
      <BreakdownSheet
        visible={breakdownMetric !== null}
        onClose={closeBreakdown}
        onBack={breakdownUid ? () => setBreakdownUid(null) : undefined}
        title={
          breakdownUid
            ? `${resolveMemberName(breakdownUid)} · ${metricTitle}`
            : `${metricTitle} by member`
        }
        total={formatCurrency(
          breakdownUid ? entryBreakdownTotal : breakdownTotal,
        )}
      >
              {breakdownUid ? (
                entryBreakdown.length > 0 ? (
                  entryBreakdown.map((entry) => (
                    <TouchableOpacity
                      key={entry.id}
                      style={styles.breakdownRow}
                      activeOpacity={entry.kind === "contribution" ? 0.8 : 1}
                      onLongPress={() =>
                        requestReversal({
                          id: entry.id,
                          amount: entry.amount,
                          type:
                            entry.kind === "contribution"
                              ? "contribution"
                              : "payout",
                          provider: entry.provider,
                          reversedAt: entry.reversedAt,
                        })
                      }
                      delayLongPress={400}
                      disabled={
                        entry.kind !== "contribution" || Boolean(entry.reversedAt)
                      }
                    >
                      <View style={styles.breakdownRowMain}>
                        <Text
                          style={styles.breakdownRowName}
                          numberOfLines={1}
                        >
                          {entry.label?.trim()
                            ? entry.label
                            : entry.kind === "contribution"
                              ? "Contribution"
                              : "Withdrawal"}
                          {entry.reversedAt ? " · reversed" : ""}
                        </Text>
                        {entry.date && (
                          <Text
                            style={styles.breakdownRowSub}
                            numberOfLines={1}
                          >
                            {formatDisplayDate(entry.date)}
                          </Text>
                        )}
                      </View>
                      <Text style={styles.breakdownRowValue}>
                        {reversingEntryId === entry.id
                          ? "Reversing…"
                          : formatCurrency(entry.amount)}
                      </Text>
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={styles.breakdownEmpty}>
                    No entries for this figure.
                  </Text>
                )
              ) : personBreakdown.length > 0 ? (
                personBreakdown.map((row) => (
                  <TouchableOpacity
                    key={row.uid}
                    style={styles.breakdownRow}
                    activeOpacity={0.8}
                    onPress={() => setBreakdownUid(row.uid)}
                  >
                    <View style={styles.breakdownRowMain}>
                      <Text style={styles.breakdownRowName} numberOfLines={1}>
                        {resolveMemberName(row.uid)}
                      </Text>
                    </View>
                    <View style={styles.breakdownRowRight}>
                      <Text style={styles.breakdownRowValue}>
                        {formatCurrency(row.amount)}
                      </Text>
                      <Icon
                        name="chevron-right"
                        size={16}
                        color={colors.text.tertiary}
                      />
                    </View>
                  </TouchableOpacity>
                ))
              ) : (
                <Text style={styles.breakdownEmpty}>
                  No members for this figure.
                </Text>
              )}
      </BreakdownSheet>
      {list}
    </>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  heroCard: {
    marginTop: spacing.xs,
    padding: spacing.lg,
    borderRadius: 16,
    backgroundColor: colors.gold.default,
    gap: spacing.md,
  },
  heroMain: { gap: spacing.xs },
  heroLabel: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.semibold,
    color: colors.text.onGold,
    opacity: 0.7,
    letterSpacing: 0.3,
  },
  heroValue: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: typography.weight.black,
    color: colors.text.onGold,
  },
  heroDivider: { height: 1, backgroundColor: colors.text.onGold, opacity: 0.15 },
  heroSplitRow: { flexDirection: "row", alignItems: "center" },
  heroStat: { flex: 1, gap: spacing.xs },
  heroStatDivider: {
    width: 1,
    alignSelf: "stretch",
    backgroundColor: colors.text.onGold,
    opacity: 0.15,
    marginHorizontal: spacing.md,
  },
  heroStatLabel: {
    fontSize: typography.size.xs,
    fontWeight: typography.weight.semibold,
    color: colors.text.onGold,
    opacity: 0.7,
  },
  heroStatValue: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    color: colors.text.onGold,
  },
  heroHint: {
    fontSize: typography.size.xs,
    color: colors.text.onGold,
    opacity: 0.6,
  },
  breakdownRowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  breakdownRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 8,
    backgroundColor: colors.bg.card,
  },
  breakdownRowMain: { flex: 1, marginRight: spacing.md },
  breakdownRowName: {
    fontSize: typography.size.base,
    color: colors.text.primary,
  },
  breakdownRowSub: {
    marginTop: 2,
    fontSize: typography.size.xs,
    color: colors.text.secondary,
  },
  breakdownRowValue: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold,
    color: colors.text.primary,
  },
  breakdownEmpty: {
    paddingVertical: spacing.md,
    fontSize: typography.size.sm,
    color: colors.text.secondary,
    textAlign: "center",
  },
  actionGrid: { marginTop: spacing.lg, gap: spacing.sm },
  requestsButton: {
    minHeight: 84,
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.gold.default,
    backgroundColor: colors.bg.card,
  },
  requestsCopy: { flex: 1, minWidth: 0 },
  requestsTitle: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.black,
    color: colors.text.primary,
  },
  requestsMeta: {
    marginTop: spacing.xs,
    fontSize: typography.size.sm,
    color: colors.text.secondary,
  },
  sectionLabelFlush: { marginTop: 0 },
  recentHeader: {
    marginTop: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  viewAllLink: {
    fontSize: typography.size.sm,
    fontWeight: typography.weight.semibold,
    color: colors.gold.light,
  },
  recentList: { marginTop: spacing.sm, gap: spacing.sm },
  recentEmpty: {
    marginTop: spacing.sm,
    fontSize: typography.size.sm,
    color: colors.text.secondary,
  },
  sectionLabel: {
    marginTop: spacing.lg,
    fontSize: typography.size.xs,
    color: colors.text.secondary,
    fontWeight: typography.weight.bold,
    letterSpacing: 0.8,
  },
  poolList: { gap: spacing.md },
  memberSearch: {
    minHeight: 48,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.tertiary,
    color: colors.text.primary,
  },
  memberRow: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 8,
    backgroundColor: colors.bg.card,
  },
  memberContent: { flex: 1, gap: spacing.xs },
  memberName: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.bold,
    color: colors.text.primary,
  },
  memberMeta: { fontSize: typography.size.sm, color: colors.text.secondary },
});

export default ContributionsAdminPanel;
