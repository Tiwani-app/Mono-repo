import { addBusinessDays } from "date-fns/addBusinessDays";
import { formatDisplayDate } from "./formatDate";

export type RefundChannel = "stripe" | "paystack" | "manual";

/**
 * Stripe states that a card refund reaches the cardholder's statement in
 * 5–10 business days, varying by issuing bank, so the outer bound is what we
 * promise — a date that arrives early is a good surprise, one that arrives
 * late is a support ticket.
 *
 * https://support.stripe.com/questions/how-long-refunds-take-to-process
 */
export const REFUND_ARRIVAL_BUSINESS_DAYS = 10;

export const getRefundArrivalDate = (refundedAt: Date) =>
  addBusinessDays(refundedAt, REFUND_ARRIVAL_BUSINESS_DAYS);

/**
 * What the member is told about a reversal. Only a gateway refund has a
 * arrival date to quote: a cash or bank-transfer entry was never refunded by
 * anybody automatically, so promising a date would be a lie.
 */
export const getRefundArrivalLabel = (
  reversedAt: Date | null | undefined,
  channel: RefundChannel,
): string | null => {
  if (!reversedAt) {
    return null;
  }
  if (channel === "manual") {
    return "Reversed · refund handled outside the app";
  }
  const arrival = getRefundArrivalDate(reversedAt);
  const provider = channel === "stripe" ? "card" : "Paystack account";
  return `Refunded to ${provider} · expect it by ${formatDisplayDate(arrival)}`;
};

/**
 * `refundId` is only set when a refund was actually raised at the gateway.
 * A Paystack entry reversed after a manual dashboard refund has a provider
 * but no id, and a cash entry has neither.
 */
export const getRefundChannel = (entry: {
  provider?: "stripe" | "paystack";
  refundId?: string | null;
}): RefundChannel => {
  if (entry.provider === "stripe" && entry.refundId) {
    return "stripe";
  }
  if (entry.provider === "paystack") {
    return "paystack";
  }
  return "manual";
};

/**
 * One sentence about where the money goes, shared by the dues and
 * contribution reversal flows so an admin is told the same thing either way.
 */
export const refundTimingSentence = (channel: RefundChannel): string => {
  if (channel === "stripe") {
    return `The refund usually reaches their card within ${REFUND_ARRIVAL_BUSINESS_DAYS} business days. Stripe keeps the original processing fee.`;
  }
  if (channel === "paystack") {
    return "Refund it in the Paystack dashboard first — confirming here only corrects the ledger.";
  }
  return "No refund is sent automatically. Return the money the way it came in.";
};

/**
 * What to tell the member after a reversal succeeds. `reversedAt` is normally
 * "now" at the call site, since the server timestamp has not landed yet.
 */
export const refundArrivalSentence = (
  channel: RefundChannel,
  reversedAt: Date,
): string => {
  if (channel === "manual") {
    return "Nothing was refunded automatically — return the money the way it came in.";
  }
  const where = channel === "stripe" ? "card" : "Paystack account";
  return `The money should reach their ${where} by ${formatDisplayDate(
    getRefundArrivalDate(reversedAt),
  )}.`;
};
