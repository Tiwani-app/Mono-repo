import React, {useEffect, useMemo, useRef, useState} from "react";
import {
  Animated,
  Modal,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import PressableScale from './PressableScale';
import {spacing, typography, useThemedStyles, AppColors} from '../../theme';
import {motion, springParams} from '../../theme/motion';
import {useReducedMotion} from '../../theme/useReducedMotion';

type FeedbackModalType = "success" | "error" | "warning" | "info";

export interface FeedbackModalProps {
  visible: boolean;
  type: FeedbackModalType;
  title: string;
  message: string;
  primaryLabel?: string;
  onPrimary: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

const iconFor = (type: FeedbackModalType) => {
  if (type === "success") {
    return "✓";
  }
  if (type === "warning") {
    return "!";
  }
  if (type === "info") {
    return "i";
  }
  return "✕";
};

const FeedbackModal = ({
  visible,
  type,
  title,
  message,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
}: FeedbackModalProps) => {
  const styles = useThemedStyles(createStyles);
  const reduceMotion = useReducedMotion();

  const resolvedPrimaryLabel =
    primaryLabel ?? (type === "success" ? "Done" : "OK");
  const dismissOnOverlay = type === "error" || type === "info";

  // The Modal has to outlive `visible` so the card can animate out before it
  // is torn down. `rendered` is what the Modal actually follows.
  const [rendered, setRendered] = useState(visible);
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  useEffect(() => {
    if (visible) {
      setRendered(true);
    }

    const animation = reduceMotion
      ? Animated.timing(progress, {
          toValue: visible ? 1 : 0,
          duration: motion.reducedFadeMs,
          useNativeDriver: true,
        })
      : Animated.spring(progress, {
          toValue: visible ? 1 : 0,
          ...springParams(motion.springs.standard),
        });

    animation.start(({finished}) => {
      // Guard against a re-show that interrupted this exit: the spring
      // redirects from wherever it visibly is, and the Modal must stay up.
      if (finished && !visibleRef.current) {
        setRendered(false);
      }
    });

    return () => animation.stop();
  }, [progress, reduceMotion, visible]);

  const cardStyle = useMemo(() => {
    // A surface should read as arriving, not as a rectangle fading up, so
    // scale and opacity move together. Under reduced motion only the fade
    // remains.
    if (reduceMotion) {
      return {opacity: progress};
    }
    return {
      opacity: progress,
      transform: [
        {
          scale: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0.94, 1],
          }),
        },
      ],
    };
  }, [progress, reduceMotion]);

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={dismissOnOverlay ? onPrimary : undefined}
    >
      {/* accessible={false}: a TouchableWithoutFeedback is one accessible element
          by default, which hid the title, message and buttons from VoiceOver
          (and UI tests) as separate items. */}
      <TouchableWithoutFeedback
        accessible={false}
        onPress={dismissOnOverlay ? onPrimary : undefined}
      >
        <Animated.View style={[styles.overlay, {opacity: progress}]}>
          <TouchableWithoutFeedback accessible={false}>
            <Animated.View style={[styles.card, cardStyle]}>
              <View style={[styles.iconCircle, styles[`iconCircle_${type}`]]}>
                <Text style={[styles.iconText, styles[`iconText_${type}`]]}>
                  {iconFor(type)}
                </Text>
              </View>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.message}>{message}</Text>
              <View style={styles.actions}>
                {secondaryLabel && onSecondary && (
                  <PressableScale
                    style={[styles.btn, styles.btnSecondary]}
                    onPress={onSecondary}
                    accessibilityRole="button"
                  >
                    <Text style={styles.btnSecondaryLabel}>{secondaryLabel}</Text>
                  </PressableScale>
                )}
                <PressableScale
                  style={[
                    styles.btn,
                    styles[`btnPrimary_${type}`],
                    secondaryLabel && onSecondary
                      ? styles.btnFlex
                      : styles.btnFull,
                  ]}
                  onPress={onPrimary}
                  accessibilityRole="button"
                >
                  <Text style={styles.btnPrimaryLabel}>
                    {resolvedPrimaryLabel}
                  </Text>
                </PressableScale>
              </View>
            </Animated.View>
          </TouchableWithoutFeedback>
        </Animated.View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const createStyles = (colors: AppColors) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.bg.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border.subtle,
    padding: spacing.xxl,
    alignItems: "center",
    gap: spacing.md,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  iconCircle_success: {
    backgroundColor: `${colors.status.success}20`,
    borderWidth: 2,
    borderColor: `${colors.status.success}60`,
  },
  iconCircle_error: {
    backgroundColor: `${colors.status.error}20`,
    borderWidth: 2,
    borderColor: `${colors.status.error}60`,
  },
  iconCircle_warning: {
    backgroundColor: `${colors.gold.default}20`,
    borderWidth: 2,
    borderColor: `${colors.gold.default}60`,
  },
  iconCircle_info: {
    backgroundColor: `${colors.status.info}20`,
    borderWidth: 2,
    borderColor: `${colors.status.info}60`,
  },
  iconText: {
    fontSize: 28,
    fontWeight: typography.weight.bold,
    lineHeight: 34,
  },
  iconText_success: { color: colors.status.success },
  iconText_error: { color: colors.status.error },
  iconText_warning: { color: colors.gold.light },
  iconText_info: { color: colors.status.info },
  title: {
    fontSize: typography.size.lg,
    fontWeight: typography.weight.bold,
    color: colors.text.primary,
    textAlign: "center",
  },
  message: {
    fontSize: typography.size.base,
    color: colors.text.secondary,
    textAlign: "center",
    lineHeight: 22,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
    width: "100%",
  },
  btn: {
    minHeight: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  btnFull: { flex: 1 },
  btnFlex: { flex: 1 },
  btnPrimary_success: { backgroundColor: colors.status.success },
  btnPrimary_error: { backgroundColor: colors.status.error },
  btnPrimary_warning: { backgroundColor: colors.gold.default },
  btnPrimary_info: { backgroundColor: colors.status.info },
  btnSecondary: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: colors.border.subtle,
    backgroundColor: colors.bg.tertiary,
  },
  btnPrimaryLabel: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.bold,
    color: colors.bg.primary,
  },
  btnSecondaryLabel: {
    fontSize: typography.size.base,
    fontWeight: typography.weight.semibold,
    color: colors.text.secondary,
  },
});

export default FeedbackModal;
