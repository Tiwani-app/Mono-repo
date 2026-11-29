import {
  ContributionEntry,
  ContributionEntryType,
  ContributionWithdrawRequest,
} from "../types/contributions";

/**
 * The fields reversal needs, so a full `ContributionEntry`, a ledger row and
 * the admin panel's flattened breakdown row all satisfy it.
 */
export interface ReversibleContribution {
  id: string;
  amount: number;
  type: ContributionEntryType;
  provider?: "stripe" | "paystack";
  reversedAt?: Date | null;
}

/**
 * Whether a contribution may still be reversed. Payouts are unwound by the
 * withdrawal flow, not here, and an entry can only be reversed once — the
 * backend enforces both, so the UI must not offer a tap certain to fail.
 */
export const isReversibleContribution = (entry: ReversibleContribution) =>
  entry.type === "contribution" && !entry.reversedAt;

/**
 * A reversed contribution has been refunded and removed from the pool's
 * `totalContributed` by the backend. Counting it here too would make every
 * client-side figure disagree with the pool document.
 */
export const isLiveContributionEntry = (entry: ContributionEntry) =>
  !entry.reversedAt;

export const getContributionTotals = (entries: ContributionEntry[]) => {
  let totalContributed = 0;
  let totalWithdrawn = 0;
  entries.filter(isLiveContributionEntry).forEach((entry) => {
    if (entry.type === "contribution") {
      totalContributed += entry.amount;
    } else if (entry.type === "payout") {
      totalWithdrawn += entry.amount;
    }
  });
  return {
    totalContributed,
    totalWithdrawn,
    available: Math.max(0, totalContributed - totalWithdrawn),
  };
};

export const getHeldWithdrawAmount = (
  requests: ContributionWithdrawRequest[],
) =>
  requests
    .filter(
      (request) =>
        request.status === "pending" || request.status === "approved",
    )
    .reduce((sum, request) => sum + request.amount, 0);

export const getMemberContributionAvailable = (
  entries: ContributionEntry[],
  requests: ContributionWithdrawRequest[],
  memberId: string,
  poolId?: string,
) => {
  const memberEntries = entries.filter(
    (entry) =>
      entry.uid === memberId && (!poolId || entry.poolId === poolId),
  );
  const memberRequests = requests.filter(
    (request) =>
      request.uid === memberId && (!poolId || request.poolId === poolId),
  );
  const { totalContributed, totalWithdrawn } =
    getContributionTotals(memberEntries);
  const held = getHeldWithdrawAmount(memberRequests);
  return Math.max(0, totalContributed - totalWithdrawn - held);
};
