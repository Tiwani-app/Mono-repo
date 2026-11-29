/**
 * What a member is told when money is sent back to them.
 *
 * Stripe states a card refund reaches the cardholder in 5–10 business days,
 * varying by issuing bank, so the outer bound is what gets promised: arriving
 * early is a pleasant surprise, arriving late is a support ticket.
 * https://support.stripe.com/questions/how-long-refunds-take-to-process
 *
 * Mirrors apps/mobile/src/utils/refundArrival.ts — the member reads this in a
 * push notification and the same estimate in the app, so the two must agree.
 */
export const REFUND_ARRIVAL_BUSINESS_DAYS = 10;

export type RefundChannel = "stripe" | "paystack" | "manual";

export const addBusinessDays = (from: Date, days: number): Date => {
  const result = new Date(from.getTime());
  let remaining = days;
  while (remaining > 0) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) {
      remaining -= 1;
    }
  }
  return result;
};

/** Matches the mobile app's formatDisplayDate ("MMM dd, yyyy"), so the push
 *  and the row the member then opens quote the same date. */
export const formatArrivalDate = (date: Date): string =>
  new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);

/**
 * `null` when there is nothing truthful to promise: no refund was raised at a
 * gateway, so a date would be invented. The admin returns that money by hand.
 */
export const refundNoticeBody = (input: {
  amount: string;
  channel: RefundChannel;
  label: string;
  refundedAt: Date;
}): string | null => {
  if (input.channel === "manual") {
    return null;
  }
  const destination =
    input.channel === "stripe" ? "your card" : "your Paystack account";
  const arrival = formatArrivalDate(
    addBusinessDays(input.refundedAt, REFUND_ARRIVAL_BUSINESS_DAYS),
  );
  return (
    `${input.amount} for ${input.label} has been refunded to ${destination}. ` +
    `It should reach you by ${arrival}.`
  );
};
