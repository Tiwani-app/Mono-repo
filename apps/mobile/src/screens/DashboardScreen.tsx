import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Icon from "../components/common/FeatherIcon";
import { SafeAreaView } from "react-native-safe-area-context";
import EmptyState from "../components/common/EmptyState";
import EventCard from "../components/events/EventCard";
import { useAccountDeletionRequests } from "../hooks/useAccountDeletionRequests";
import { useEvents } from "../hooks/useEvents";
import { useFinance } from "../hooks/useFinance";
import { useJoinRequests } from "../hooks/useJoinRequests";
import { useMembers } from "../hooks/useMembers";
import { useNotifications } from "../hooks/useNotifications";
import {spacing, typography, useThemeColors, useThemeId, useThemedStyles, AppColors} from '../theme';
import {
  getFinanceStanding,
  getFinanceStandingColor,
} from "../utils/financeStanding";
import { getFinanceTotals } from "../utils/financeTotals";
import { visibleUpcomingEvents } from "../utils/eventGuards";
import { formatCompactCurrency } from "../utils/formatCurrency";
import { formatRelativeTime } from "../utils/formatDate";
import {
  formatPendingReviewCount,
  getPendingJoinRequests,
} from "../utils/joinRequests";
import { isAdmin } from "../utils/roleGuard";
import { useAuthStore } from "../store/authStore";
import { getDashboardQuickActions } from "./dashboardQuickActions";
import {
  getNotificationColors,
  NOTIFICATION_ICONS,
} from "../utils/notificationPresentation";

const StatTile = ({ accentColor, label, onPress, subLabel, value }: any) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity
    disabled={!onPress}
    onPress={onPress}
    activeOpacity={0.85}
    style={[styles.statTile, { borderTopColor: accentColor }]}
  >
    <View style={styles.statMainAction}>
      <Text
        style={styles.statValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.65}
      >
        {value}
      </Text>
      <View style={styles.statLabelRow}>
        <Text style={styles.statLabel}>{label}</Text>
        {onPress ? (
          <Icon name="chevron-right" size={14} color={colors.text.tertiary} />
        ) : null}
      </View>
      <Text style={styles.statSub}>{subLabel}</Text>
    </View>
  </TouchableOpacity>
  );
};

const QuickAction = ({ icon, label, onPress }: any) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity
    style={styles.quickAction}
    onPress={onPress}
    activeOpacity={0.8}
  >
    <Icon name={icon} size={18} color={colors.gold.default} />
    <Text style={styles.quickLabel}>{label}</Text>
  </TouchableOpacity>
  );
};

const formatPendingDeletionCount = (count: number) =>
  `${count} pending deletion ${count === 1 ? "request" : "requests"}`;

const RequestReviewAction = ({
  icon,
  meta,
  onPress,
  title,
}: {
  icon: string;
  meta: string;
  onPress: () => void;
  title: string;
}) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity
    style={styles.requestReview}
    onPress={onPress}
    activeOpacity={0.85}
  >
    <View style={styles.requestIcon}>
      <Icon name={icon} size={18} color={colors.gold.default} />
    </View>
    <View style={styles.requestCopy}>
      <Text style={styles.requestTitle}>{title}</Text>
      <Text style={styles.requestMeta}>{meta}</Text>
    </View>
    <Icon name="chevron-right" size={18} color={colors.text.tertiary} />
  </TouchableOpacity>
  );
};

const DashboardScreen = ({ navigation }: any) => {
  const colors = useThemeColors();
  const themeId = useThemeId();
  const styles = useThemedStyles(createStyles);

  const { user } = useAuthStore();
  const admin = isAdmin(user);
  const { events, error: eventsError, loading: eventsLoading } = useEvents();
  const {
    error: financeError,
    ledgerEntries,
    loading: financeLoading,
  } = useFinance(undefined, admin);
  const {
    members,
    error: membersError,
    loading: membersLoading,
  } = useMembers({
    enabled: admin,
  });
  const { error: requestsError, requests } = useJoinRequests({
    enabled: admin,
  });
  const { error: deletionRequestsError, requests: deletionRequests } =
    useAccountDeletionRequests({ enabled: admin });
  const {
    error: notificationsError,
    loading: notificationsLoading,
    notifications,
    unreadCount,
  } = useNotifications();
  const firstName = user?.fullName.split(" ")[0] ?? "there";
  const quickActions = getDashboardQuickActions(admin, navigation);
  const pendingRequests = getPendingJoinRequests(requests);
  const pendingDeletionRequests = deletionRequests.filter(
    (request) => request.status === "requested",
  );
  const upcomingEvents = visibleUpcomingEvents(events);
  const activeMembers = members.filter((member) => member.status === "active");
  const overdueMembers = members.filter(
    (member) =>
      getFinanceStanding(member.financialStatus, member.outstandingBalance) ===
      "overdue",
  );
  const userFinanceStanding = getFinanceStanding(
    user?.financialStatus,
    user?.outstandingBalance ?? 0,
  );
  const { totalPaid: totalCollected } = getFinanceTotals(ledgerEntries);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.greetingRow}>
          <View>
            <Text style={styles.kicker}>Hello,</Text>
            <Text style={styles.name}>{firstName}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => navigation.navigate("Notifications")}
              style={styles.headerButton}
            >
              <Icon name="bell" size={18} color={colors.text.secondary} />
              {unreadCount > 0 && <View style={styles.badgeDot} />}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => navigation.navigate("Settings")}
              style={styles.headerButton}
            >
              <Icon name="settings" size={18} color={colors.text.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.statsGrid}>
          {admin ? (
            <>
              <StatTile
                value={membersLoading ? "…" : String(members.length)}
                label="Members"
                subLabel={
                  membersLoading ? "loading" : `${activeMembers.length} active`
                }
                accentColor={colors.gold.default}
                onPress={() => navigation.navigate("MembersList")}
              />
              <StatTile
                value={eventsLoading ? "…" : String(upcomingEvents.length)}
                label="Events"
                subLabel="upcoming"
                accentColor={colors.status.info}
              />
              <StatTile
                value={
                  financeLoading ? "…" : formatCompactCurrency(totalCollected)
                }
                label="Collected"
                subLabel={financeLoading ? "loading" : "Total"}
                accentColor={colors.status.success}
              />
              <StatTile
                value={membersLoading ? "…" : String(overdueMembers.length)}
                label="Overdue"
                subLabel={overdueMembers.length === 1 ? "member" : "members"}
                accentColor={colors.status.error}
              />
            </>
          ) : (
            <>
              <StatTile
                value={eventsLoading ? "…" : String(upcomingEvents.length)}
                label="Events"
                subLabel="upcoming"
                accentColor={colors.status.info}
              />
              <StatTile
                value={
                  userFinanceStanding === "clear"
                    ? "Clear"
                    : userFinanceStanding === "overdue"
                      ? "Overdue"
                      : "Balance"
                }
                label="My Status"
                subLabel={
                  userFinanceStanding === "clear"
                    ? "good standing"
                    : userFinanceStanding === "overdue"
                      ? "dues overdue"
                      : "dues due"
                }
                accentColor={getFinanceStandingColor(userFinanceStanding)}
              />
            </>
          )}
        </View>

        {admin && pendingRequests.length > 0 && (
          <RequestReviewAction
            icon="inbox"
            meta={formatPendingReviewCount(pendingRequests.length)}
            onPress={() => navigation.navigate("JoinRequests")}
            title="Join Requests"
          />
        )}

        {admin && pendingDeletionRequests.length > 0 && (
          <RequestReviewAction
            icon="user-x"
            meta={formatPendingDeletionCount(pendingDeletionRequests.length)}
            onPress={() => navigation.navigate("AccountDeletionRequests")}
            title="Deletion Requests"
          />
        )}

        {admin &&
        (membersError ||
          requestsError ||
          deletionRequestsError ||
          financeError) ? (
          <EmptyState
            icon="!"
            title="Admin summary unavailable"
            message={
              membersError ??
              requestsError ??
              deletionRequestsError ??
              financeError ??
              "Please try again."
            }
          />
        ) : null}

        <Text style={styles.sectionLabel}>QUICK ACTIONS</Text>
        <View style={styles.quickGrid}>
          {quickActions.map(({ icon, label, onPress }) => (
            <QuickAction
              key={label}
              icon={icon}
              label={label}
              onPress={onPress}
            />
          ))}
        </View>

        <Text style={styles.sectionLabel}>UPCOMING</Text>
        {eventsLoading ? (
          <View style={styles.sectionLoading}>
            <ActivityIndicator color={colors.gold.default} />
          </View>
        ) : eventsError ? (
          <EmptyState
            icon="!"
            title="Events unavailable"
            message={eventsError}
          />
        ) : upcomingEvents.length === 0 ? (
          <EmptyState
            icon="!"
            title="No upcoming events"
            message="New events will appear here."
          />
        ) : (
          upcomingEvents.slice(0, 2).map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onPress={(pressedEvent) =>
                navigation.navigate("Events", {
                  screen: "EventDetail",
                  params: { eventId: pressedEvent.id },
                })
              }
            />
          ))
        )}

        <Text style={styles.sectionLabel}>RECENT ACTIVITY</Text>
        {notificationsLoading ? (
          <View style={styles.sectionLoading}>
            <ActivityIndicator color={colors.gold.default} />
          </View>
        ) : notificationsError ? (
          <EmptyState
            icon="!"
            title="Activity unavailable"
            message={notificationsError}
          />
        ) : notifications.length === 0 ? (
          <EmptyState
            icon="!"
            title="No recent activity"
            message="Updates will appear here."
          />
        ) : (
          notifications.slice(0, 3).map((item) => {
            const color = getNotificationColors(colors, themeId)[item.type];
            return (
              <View
                key={item.id}
                style={[styles.activityRow, { borderLeftColor: color }]}
              >
                <View
                  style={[
                    styles.activityIconBox,
                    { backgroundColor: `${color}22` },
                  ]}
                >
                  <Icon
                    name={NOTIFICATION_ICONS[item.type]}
                    size={15}
                    color={color}
                  />
                </View>
                <View style={styles.activityText}>
                  <Text style={styles.activityTitle}>{item.title}</Text>
                  <Text style={styles.activityTime}>
                    {formatRelativeTime(item.sentAt)}
                  </Text>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg.secondary },
  content: { padding: spacing.lg, gap: spacing.lg },
  greetingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  kicker: { fontSize: typography.size.base, color: colors.text.secondary },
  name: {
    fontSize: typography.size.xxxl,
    fontWeight: typography.weight.black,
    color: colors.text.primary,
  },
  headerActions: { flexDirection: "row", gap: spacing.sm },
  headerButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg.card,
  },
  badgeDot: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.status.error,
  },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  statTile: {
    width: "48%",
    minHeight: 96,
    padding: spacing.md,
    borderTopWidth: 3,
    borderRadius: 8,
    backgroundColor: colors.bg.card,
  },
  statMainAction: { gap: spacing.xs },
  statValue: {
    fontSize: typography.size.xxl,
    fontWeight: typography.weight.black,
    color: colors.text.primary,
  },
  statLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  statLabel: { fontSize: typography.size.base, color: colors.text.secondary },
  statSub: { fontSize: typography.size.sm, color: colors.text.tertiary },
  sectionLabel: {
    marginTop: spacing.sm,
    fontSize: typography.size.xs,
    fontWeight: typography.weight.bold,
    color: colors.text.secondary,
    letterSpacing: 0.8,
  },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  sectionLoading: {
    minHeight: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  quickAction: {
    width: "31%",
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderRadius: 8,
    backgroundColor: colors.bg.card,
  },
  quickLabel: {
    fontSize: typography.size.xs,
    color: colors.text.primary,
    textAlign: "center",
  },
  requestReview: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.card,
  },
  requestIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg.elevated,
  },
  requestCopy: { flex: 1, gap: spacing.xs },
  requestTitle: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.bold,
    color: colors.text.primary,
  },
  requestMeta: {
    fontSize: typography.size.sm,
    color: colors.text.secondary,
  },
  activityRow: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 8,
    borderLeftWidth: 4,
    backgroundColor: colors.bg.card,
  },
  activityIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  activityText: { flex: 1, gap: spacing.xs },
  activityTitle: { fontSize: typography.size.base, color: colors.text.primary },
  activityTime: { fontSize: typography.size.sm, color: colors.text.tertiary },
});

export default DashboardScreen;
