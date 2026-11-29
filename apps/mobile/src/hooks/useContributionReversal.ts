import { useCallback, useState } from "react";
import { FeedbackModalProps } from "../components/common/FeedbackModal";
import { reverseContribution } from "../services/contributionsService";
import { ReversibleContribution } from "../utils/contributionTotals";
import { formatCurrency } from "../utils/formatCurrency";
import {
  RefundChannel,
  refundArrivalSentence,
  refundTimingSentence,
} from "../utils/refundArrival";

// Stripe refunds inside the callable; Paystack has no refund API wired up, so
// the admin refunds in the Paystack dashboard and confirms it here before the
// pool total is unwound. A cash/bank entry has no gateway to refund at all.
//
// The entry has no refundId until the reversal runs, so the channel is read
// from the provider that took the money in the first place.
const intendedChannel = (entry: ReversibleContribution): RefundChannel =>
  entry.provider ?? "manual";

const reversalMessage = (entry: ReversibleContribution) =>
  `Reverse this ${formatCurrency(entry.amount)} contribution and remove it from the pool total? ${refundTimingSentence(
    intendedChannel(entry),
  )}`;

/**
 * The confirm-refund-unwind flow for a contribution, shared by every screen
 * that lists contributions: the admin panel breakdown, the contribution
 * ledger, and a member's finance tab. Owns its own modal so a host screen can
 * keep whatever modal state it already has.
 */
export const useContributionReversal = () => {
  const [modal, setModal] = useState<FeedbackModalProps | null>(null);
  const [reversingEntryId, setReversingEntryId] = useState<string | null>(null);

  const closeModal = useCallback(() => setModal(null), []);

  const requestReversal = useCallback(
    (entry: ReversibleContribution) => {
      if (entry.type !== "contribution" || reversingEntryId) {
        return;
      }
      if (entry.reversedAt) {
        setModal({
          visible: true,
          type: "info",
          title: "Already reversed",
          message: "This contribution has already been reversed.",
          onPrimary: closeModal,
        });
        return;
      }
      const isPaystack = entry.provider === "paystack";
      setModal({
        visible: true,
        type: "warning",
        title: "Reverse contribution",
        message: reversalMessage(entry),
        primaryLabel: isPaystack ? "Already refunded — reverse" : "Reverse",
        onPrimary: async () => {
          closeModal();
          try {
            setReversingEntryId(entry.id);
            await reverseContribution({
              entryId: entry.id,
              refundedExternally: isPaystack,
            });
            setModal({
              visible: true,
              type: "success",
              title: "Contribution reversed",
              message: `${formatCurrency(entry.amount)} was removed from the pool total. ${refundArrivalSentence(
                intendedChannel(entry),
                new Date(),
              )}`,
              onPrimary: closeModal,
            });
          } catch (reverseError) {
            setModal({
              visible: true,
              type: "error",
              title: "Contribution not reversed",
              message:
                reverseError instanceof Error
                  ? reverseError.message
                  : "Please try again.",
              onPrimary: closeModal,
            });
          } finally {
            setReversingEntryId(null);
          }
        },
        secondaryLabel: "Cancel",
        onSecondary: closeModal,
      });
    },
    [closeModal, reversingEntryId],
  );

  return { modal, requestReversal, reversingEntryId, closeModal };
};
