import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Icon from "../common/FeatherIcon";
import Badge from "../common/Badge";
import ProgressBar from "../common/ProgressBar";
import {spacing, typography, useThemeColors, useThemedStyles, AppColors} from '../../theme';
import { EventStatus, TiwaniEvent, getCategoryColors } from "../../types/event";
import { formatEventDate, formatEventTime } from "../../utils/formatDate";

const getStatusColors = (colors: AppColors): Record<EventStatus, string> => ({
  draft: colors.text.tertiary,
  published: colors.status.success,
  cancelled: colors.status.error,
  completed: colors.text.secondary,
});

interface Props {
  event: TiwaniEvent;
  onPress: (event: TiwaniEvent) => void;
}

const EventCard = ({ event, onPress }: Props) => {
  const colors = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const STATUS_COLORS = getStatusColors(colors);

  const categoryColor = getCategoryColors(colors)[event.category];
  const progress =
    event.capacity > 0 ? event.rsvpCount / event.capacity : 0;
  const capacityLabel =
    event.capacity > 0
      ? `${event.rsvpCount}/${event.capacity}`
      : `${event.rsvpCount}`;

  return (
    <TouchableOpacity
      onPress={() => onPress(event)}
      activeOpacity={0.8}
      style={[styles.card, { borderLeftColor: categoryColor }]}
    >
      <View style={styles.topRow}>
        <Badge label={event.category.toUpperCase()} color={categoryColor} />
        <View style={styles.badgeGroup}>
          {event.status !== "published" && (
            <Badge label={event.status.toUpperCase()} color={STATUS_COLORS[event.status]} />
          )}
          <Text style={styles.count}>{capacityLabel}</Text>
        </View>
      </View>
      <Text style={styles.title}>{event.title}</Text>
      <View style={styles.metaRow}>
        <Icon name="clock" size={14} color={colors.text.secondary} />
        <Text style={styles.meta}>
          {formatEventDate(event.dateTime)} · {formatEventTime(event.dateTime)}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Icon
          name={event.location ? "map-pin" : "video"}
          size={14}
          color={colors.text.secondary}
        />
        <Text style={styles.meta}>{event.location || "Online"}</Text>
      </View>
      {event.capacity > 0 && (
        <ProgressBar value={progress} color={categoryColor} />
      )}
    </TouchableOpacity>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.bg.card,
    borderRadius: 8,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderColor: colors.border.subtle,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  badgeGroup: { alignItems: "flex-end", gap: spacing.xs },
  title: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    color: colors.text.primary,
  },
  metaRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  meta: {
    flex: 1,
    fontSize: typography.size.base,
    color: colors.text.secondary,
  },
  count: {
    fontSize: typography.size.sm,
    color: colors.text.tertiary,
    fontWeight: typography.weight.semibold,
  },
});

// Memoized so list re-renders skip unchanged event rows.
export default React.memo(EventCard);
