import { FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "./firebase";

export type ContributionEntryType = "contribution" | "payout";

/**
 * Distinguishes an admin manually keying in a bank-transfer/cash
 * contribution from a payment gateway confirming one, per
 * payment-feature.md §5.1 — both land in the same `contributions` document
 * shape via `applyContributionEntry`.
 */
export type ContributionSource =
  | { kind: "admin_recorded"; paymentMethod: string; reference: string }
  | {
      kind: "gateway";
      provider: "stripe" | "paystack";
      paymentIntentId: string;
      paymentMethod: string;
      reference: string;
    };

export interface ApplyContributionEntryInput {
  orgId: string;
  memberId: string;
  amount: number;
  note: string;
  poolSnap: FirebaseFirestore.DocumentSnapshot;
  source: ContributionSource;
  actor: { uid: string; role: string; fullName: string; email: string; phone: string };
}

export interface ApplyContributionEntryResult {
  entryId: string;
  poolId: string;
}

/**
 * Records a contribution against an active pool: validates the pool is
 * open, writes the `contributions` entry, updates the pool's
 * `totalContributed`/`contributorCount` bookkeeping, and writes the audit
 * log — the exact mechanic `recordContribution` and `recordBulkContributions`
 * both need, so a fix here reaches every caller.
 */
export const applyContributionEntry = async (
  input: ApplyContributionEntryInput,
): Promise<ApplyContributionEntryResult> => {
  const { orgId, memberId, amount, note, poolSnap, source, actor } = input;
  const poolData = poolSnap.data() ?? {};
  if (poolData.status !== "active") {
    throw new HttpsError(
      "failed-precondition",
      "Contributions can only be recorded against an active pool.",
    );
  }

  const existingForMember = await db
    .collection("contributions")
    .where("orgId", "==", orgId)
    .where("memberId", "==", memberId)
    .where("poolId", "==", poolSnap.id)
    .where("type", "==", "contribution")
    .limit(1)
    .get();
  const isFirstContribution = existingForMember.empty;

  const entryRef = db.collection("contributions").doc();
  const entryType: ContributionEntryType = "contribution";
  const label = `${poolData.label ?? "Contribution"}`;

  await db.runTransaction(async (transaction) => {
    transaction.set(entryRef, {
      entryId: entryRef.id,
      orgId,
      memberId,
      poolId: poolSnap.id,
      type: entryType,
      label,
      amount,
      paymentMethod: source.paymentMethod,
      reference: source.reference || null,
      note,
      recordedBy: actor.uid,
      recordedByName: actor.fullName,
      recordedByEmail: actor.email,
      recordedByPhone: actor.phone,
      createdAt: FieldValue.serverTimestamp(),
      paidAt: FieldValue.serverTimestamp(),
      ...(source.kind === "gateway"
        ? { paymentIntentId: source.paymentIntentId, provider: source.provider }
        : {}),
    });
    transaction.update(poolSnap.ref, {
      totalContributed: FieldValue.increment(amount),
      ...(isFirstContribution
        ? { contributorCount: FieldValue.increment(1) }
        : {}),
    });
    transaction.set(db.collection("audit_logs").doc(), {
      action: "contribution.recorded",
      actorUid: actor.uid,
      actorRole: actor.role,
      orgId,
      targetPath: entryRef.path,
      details: {
        entryId: entryRef.id,
        memberId,
        poolId: poolSnap.id,
        amount,
      },
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { entryId: entryRef.id, poolId: poolSnap.id };
};

export interface ReverseContributionEntryInput {
  entryRef: FirebaseFirestore.DocumentReference;
  note: string;
  /** Stripe refund id when the money was actually returned, else null. */
  refundId: string | null;
  actor: { uid: string; role: string };
}

export interface ReverseContributionEntryResult {
  entryId: string;
  poolId: string;
  memberId: string;
  label: string;
  amount: number;
  contributorRemoved: boolean;
}

/**
 * Reverses a contribution, unwinding exactly what `applyContributionEntry`
 * did: the pool's `totalContributed`, and `contributorCount` when this was
 * the member's last remaining contribution to that pool.
 *
 * Mirrors `finance.ts::reversePayment` for the charge side. The caller
 * refunds at the gateway *before* calling this, for the same reason: if the
 * refund fails, the pool total must stay as it was rather than shrink while
 * the member's money is still with the provider.
 *
 * Pool status is not checked. A member can ask for their money back after a
 * pool closes, and refusing would leave the refund done at the gateway with
 * the pool total overstating what was actually collected. `totalWithdrawn`
 * is tracked separately, so payouts are unaffected by this arithmetic.
 */
/**
 * Whether reversing this entry should also drop the pool's `contributorCount`.
 *
 * The count tracks members, not entries, so it only comes down when the member
 * has no other live contribution to the pool. Exported for unit testing:
 * getting it wrong silently corrupts a figure nothing else recomputes.
 */
export const removesContributor = (
  siblings: { id: string; reversedAt?: unknown }[],
  reversedEntryId: string,
): boolean =>
  siblings.filter(
    (entry) => entry.id !== reversedEntryId && !entry.reversedAt,
  ).length === 0;

export const reverseContributionEntry = async (
  input: ReverseContributionEntryInput,
): Promise<ReverseContributionEntryResult> => {
  const { entryRef, note, refundId, actor } = input;

  return db.runTransaction(async (transaction) => {
    const entrySnap = await transaction.get(entryRef);
    const entry = entrySnap.data();
    if (!entry) {
      throw new HttpsError("not-found", "Contribution not found.");
    }
    if (entry.type !== "contribution") {
      throw new HttpsError(
        "failed-precondition",
        "Only contributions can be reversed; payouts are handled separately.",
      );
    }
    if (entry.reversedAt) {
      throw new HttpsError(
        "failed-precondition",
        "This contribution has already been reversed.",
      );
    }
    const amount = typeof entry.amount === "number" ? entry.amount : 0;
    if (amount <= 0) {
      throw new HttpsError("failed-precondition", "Contribution amount is invalid.");
    }

    const poolRef = db.collection("contribution_pools").doc(String(entry.poolId));
    const poolSnap = await transaction.get(poolRef);
    if (!poolSnap.exists) {
      throw new HttpsError("not-found", "Contribution pool not found.");
    }

    // `contributorCount` counts members, not entries, so it only comes down
    // when this was the member's last live contribution to the pool. Filtered
    // in code because "not reversed" means the field is absent, which
    // Firestore cannot query for.
    const siblings = await transaction.get(
      db
        .collection("contributions")
        .where("orgId", "==", entry.orgId)
        .where("memberId", "==", entry.memberId)
        .where("poolId", "==", entry.poolId)
        .where("type", "==", "contribution"),
    );
    const contributorRemoved = removesContributor(
      siblings.docs.map((doc) => ({ id: doc.id, reversedAt: doc.data().reversedAt })),
      entryRef.id,
    );

    transaction.update(entryRef, {
      reversedAt: FieldValue.serverTimestamp(),
      reversedBy: actor.uid,
      reversalNote: note,
      // `refundedAt` is when the money started its way back, which is what
      // the arrival estimate shown to the member counts from.
      ...(refundId
        ? { refundId, refundedAt: FieldValue.serverTimestamp() }
        : {}),
    });
    transaction.update(poolRef, {
      totalContributed: FieldValue.increment(-amount),
      ...(contributorRemoved ? { contributorCount: FieldValue.increment(-1) } : {}),
    });
    transaction.set(db.collection("audit_logs").doc(), {
      action: "contribution.reversed",
      actorUid: actor.uid,
      actorRole: actor.role,
      orgId: entry.orgId,
      targetPath: entryRef.path,
      details: {
        entryId: entryRef.id,
        memberId: entry.memberId,
        poolId: entry.poolId,
        amount,
        contributorRemoved,
        poolStatusAtReversal: poolSnap.data()?.status ?? null,
        ...(refundId ? { refundId, provider: entry.provider ?? null } : {}),
      },
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      entryId: entryRef.id,
      poolId: String(entry.poolId),
      memberId: String(entry.memberId ?? ""),
      label: String(entry.label ?? "Contribution"),
      amount,
      contributorRemoved,
    };
  });
};
