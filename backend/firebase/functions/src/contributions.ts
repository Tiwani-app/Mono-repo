import { FieldValue } from "firebase-admin/firestore";
import { writeAuditLog } from "./audit";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  formatNotificationCurrency,
  publishOrgAnnouncement,
} from "./activityNotifications";
import { assertMemberInOrg, assertSameOrg, requireActiveUser } from "./authz";
import {
  applyContributionEntry,
  ContributionEntryType,
  reverseContributionEntry,
} from "./contributionsLedgerService";
import { db } from "./firebase";
import { RefundChannel, refundNoticeBody } from "./refundNotice";
import { getStripeClient, stripeSecretKey } from "./stripeClient";
import { AuthenticatedUser } from "./types";
import {
  stringField,
  optionalStringField,
  positiveAmountField,
  recordFromData,
  memberIdsField,
  optionalDateField,
} from "./validation";

type WithdrawStatus = "pending" | "approved" | "rejected" | "paid";
type PoolStatus = "active" | "closed";

const optionalPositiveAmountField = (data: unknown, field: string): number => {
  const value = recordFromData(data)[field];
  if (value === undefined || value === null || value === "" || value === 0) {
    return 0;
  }
  return positiveAmountField(data, field);
};

const actorFields = (user: AuthenticatedUser) => ({
  recordedBy: user.uid,
  recordedByName: user.profile.fullName,
  recordedByEmail: user.profile.email,
  recordedByPhone: user.profile.phone,
});

const creatorFields = (user: AuthenticatedUser) => ({
  createdBy: user.uid,
  createdByName: user.profile.fullName,
  createdByEmail: user.profile.email,
  createdByPhone: user.profile.phone,
});

const getActivePool = async (orgId: string, poolId?: string) => {
  if (poolId) {
    const snapshot = await db.collection("contribution_pools").doc(poolId).get();
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Contribution pool not found.");
    }
    const data = snapshot.data() ?? {};
    if (data.orgId !== orgId) {
      throw new HttpsError(
        "permission-denied",
        "This record does not belong to your organisation.",
      );
    }
    return snapshot;
  }

  const pools = await db
    .collection("contribution_pools")
    .where("orgId", "==", orgId)
    .where("status", "==", "active")
    .limit(2)
    .get();
  if (pools.empty) {
    throw new HttpsError(
      "failed-precondition",
      "Create an active contribution pool before recording contributions.",
    );
  }
  if (pools.size > 1) {
    throw new HttpsError(
      "failed-precondition",
      "Multiple active contribution pools found. Close extras before continuing.",
    );
  }
  return pools.docs[0];
};

const memberAvailableBalance = async (
  orgId: string,
  memberId: string,
  poolId: string,
): Promise<number> => {
  const [entriesSnap, requestsSnap] = await Promise.all([
    db
      .collection("contributions")
      .where("orgId", "==", orgId)
      .where("memberId", "==", memberId)
      .where("poolId", "==", poolId)
      .get(),
    db
      .collection("contribution_withdraw_requests")
      .where("orgId", "==", orgId)
      .where("memberId", "==", memberId)
      .where("poolId", "==", poolId)
      .get(),
  ]);

  let contributed = 0;
  let withdrawn = 0;
  entriesSnap.docs.forEach((doc) => {
    const data = doc.data();
    const amount = typeof data.amount === "number" ? data.amount : 0;
    if (data.type === "contribution") {
      contributed += amount;
    } else if (data.type === "payout") {
      withdrawn += amount;
    }
  });

  let held = 0;
  requestsSnap.docs.forEach((doc) => {
    const data = doc.data();
    const amount = typeof data.amount === "number" ? data.amount : 0;
    const status = data.status as WithdrawStatus;
    if (status === "pending" || status === "approved") {
      held += amount;
    }
  });

  return Math.max(0, contributed - withdrawn - held);
};

export const createContributionPool = onCall(async (request) => {
  const user = await requireActiveUser(request, ["admin"]);
  const name = stringField(request.data, "name", { maxLength: 120 });
  const expectedAmount = optionalPositiveAmountField(request.data, "expectedAmount");
  const endDate = optionalDateField(request.data, "endDate");
  const note = optionalStringField(request.data, "note", { maxLength: 500 });

  const poolRef = db.collection("contribution_pools").doc();
  const status: PoolStatus = "active";
  await poolRef.set({
    poolId: poolRef.id,
    orgId: user.profile.orgId,
    label: name,
    expectedAmount,
    endDate,
    note,
    status,
    totalContributed: 0,
    totalWithdrawn: 0,
    contributorCount: 0,
    ...creatorFields(user),
    createdAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog(user, "contribution_pool.created", poolRef.path, { poolId: poolRef.id, name, expectedAmount });

  await publishOrgAnnouncement({
    orgId: user.profile.orgId,
    type: "finance",
    title: "New contribution pool",
    body: `${name} is open for contributions.`,
    relatedDocId: poolRef.id,
    sentBy: user.uid,
    target: { route: "my_contributions" },
    audit: {
      action: "contribution_pool.announced",
      actorUid: user.uid,
      actorRole: user.profile.role,
      details: { poolId: poolRef.id },
    },
  });

  return { ok: true, poolId: poolRef.id };
});

export const closeContributionPool = onCall(async (request) => {
  const user = await requireActiveUser(request, ["admin"]);
  const poolId = stringField(request.data, "poolId", { maxLength: 160 });
  const poolRef = db.collection("contribution_pools").doc(poolId);

  const snapshot = await poolRef.get();
  if (!snapshot.exists) {
    throw new HttpsError("not-found", "Contribution pool not found.");
  }
  const data = snapshot.data() ?? {};
  assertSameOrg(user, data.orgId);
  if (data.status !== "active") {
    throw new HttpsError("failed-precondition", "Only active pools can be closed.");
  }

  const pending = await db
    .collection("contribution_withdraw_requests")
    .where("orgId", "==", user.profile.orgId)
    .where("poolId", "==", poolId)
    .where("status", "in", ["pending", "approved"])
    .limit(1)
    .get();
  if (!pending.empty) {
    throw new HttpsError(
      "failed-precondition",
      "Resolve pending or approved withdrawal requests before closing the pool.",
    );
  }

  await poolRef.update({
    status: "closed" satisfies PoolStatus,
    closedAt: FieldValue.serverTimestamp(),
    closedBy: user.uid,
  });
  await writeAuditLog(user, "contribution_pool.closed", poolRef.path, { poolId });

  return { ok: true, poolId };
});

export const recordContribution = onCall(async (request) => {
  const user = await requireActiveUser(request, ["admin"]);
  const memberId = stringField(request.data, "memberId", { maxLength: 160 });
  const amount = positiveAmountField(request.data, "amount");
  const paymentMethod = stringField(request.data, "paymentMethod", {
    maxLength: 120,
  });
  const reference = optionalStringField(request.data, "reference", {
    maxLength: 160,
  });
  const note = optionalStringField(request.data, "note", { maxLength: 500 });
  const poolIdInput = optionalStringField(request.data, "poolId", {
    maxLength: 160,
  });

  const memberSnap = await db.collection("users").doc(memberId).get();
  assertMemberInOrg(user, memberSnap);
  const poolSnap = await getActivePool(
    user.profile.orgId,
    poolIdInput || undefined,
  );
  const result = await applyContributionEntry({
    orgId: user.profile.orgId,
    memberId,
    amount,
    note,
    poolSnap,
    source: { kind: "admin_recorded", paymentMethod, reference },
    actor: {
      uid: user.uid,
      role: user.profile.role,
      fullName: user.profile.fullName,
      email: user.profile.email,
      phone: user.profile.phone,
    },
  });

  return { ok: true, ...result };
});

export const recordBulkContributions = onCall(async (request) => {
  const user = await requireActiveUser(request, ["admin"]);
  const memberIds = memberIdsField(request.data);
  if (memberIds.length > 50) {
    throw new HttpsError(
      "invalid-argument",
      "Bulk contributions are limited to 50 members at a time.",
    );
  }
  const amount = positiveAmountField(request.data, "amount");
  const paymentMethod = stringField(request.data, "paymentMethod", {
    maxLength: 120,
  });
  const reference = optionalStringField(request.data, "reference", {
    maxLength: 160,
  });
  const note = optionalStringField(request.data, "note", { maxLength: 500 });
  const poolIdInput = optionalStringField(request.data, "poolId", {
    maxLength: 160,
  });

  const poolSnap = await getActivePool(
    user.profile.orgId,
    poolIdInput || undefined,
  );

  const memberSnaps = await Promise.all(
    memberIds.map((memberId) => db.collection("users").doc(memberId).get()),
  );
  memberSnaps.forEach((snap) => assertMemberInOrg(user, snap));

  const results: { entryId: string; memberId: string; ok: boolean }[] = [];
  for (const memberId of memberIds) {
    const result = await applyContributionEntry({
      orgId: user.profile.orgId,
      memberId,
      amount,
      note,
      poolSnap,
      source: { kind: "admin_recorded", paymentMethod, reference },
      actor: {
        uid: user.uid,
        role: user.profile.role,
        fullName: user.profile.fullName,
        email: user.profile.email,
        phone: user.profile.phone,
      },
    });
    results.push({
      ok: true,
      memberId,
      entryId: result.entryId,
    });
  }

  return { ok: true, count: results.length, results };
});

export const requestContributionWithdrawal = onCall(async (request) => {
  const user = await requireActiveUser(request);
  const amount = positiveAmountField(request.data, "amount");
  const reason = optionalStringField(request.data, "reason", { maxLength: 500 });
  const poolIdInput = optionalStringField(request.data, "poolId", {
    maxLength: 160,
  });

  const poolSnap = await getActivePool(
    user.profile.orgId,
    poolIdInput || undefined,
  );
  if ((poolSnap.data() ?? {}).status !== "active") {
    throw new HttpsError(
      "failed-precondition",
      "Withdrawals can only be requested from an active pool.",
    );
  }

  const openRequests = await db
    .collection("contribution_withdraw_requests")
    .where("orgId", "==", user.profile.orgId)
    .where("memberId", "==", user.uid)
    .where("poolId", "==", poolSnap.id)
    .where("status", "in", ["pending", "approved"])
    .limit(1)
    .get();
  if (!openRequests.empty) {
    throw new HttpsError(
      "failed-precondition",
      "You already have an open withdrawal request.",
    );
  }

  const available = await memberAvailableBalance(
    user.profile.orgId,
    user.uid,
    poolSnap.id,
  );
  if (amount > available) {
    throw new HttpsError(
      "failed-precondition",
      `Requested amount exceeds your available balance of ${formatNotificationCurrency(available)}.`,
    );
  }

  const requestRef = db.collection("contribution_withdraw_requests").doc();
  const status: WithdrawStatus = "pending";
  await requestRef.set({
    requestId: requestRef.id,
    orgId: user.profile.orgId,
    memberId: user.uid,
    memberName: user.profile.fullName,
    poolId: poolSnap.id,
    amount,
    reason,
    status,
    createdAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog(user, "contribution_withdrawal.requested", requestRef.path, {
      requestId: requestRef.id,
      poolId: poolSnap.id,
      amount,
    });

  return { ok: true, requestId: requestRef.id };
});

export const reviewContributionWithdrawal = onCall(async (request) => {
  const user = await requireActiveUser(request, ["admin"]);
  const requestId = stringField(request.data, "requestId", { maxLength: 160 });
  const decision = stringField(request.data, "decision", { maxLength: 40 });
  if (decision !== "approve" && decision !== "reject") {
    throw new HttpsError(
      "invalid-argument",
      'Decision must be "approve" or "reject".',
    );
  }
  const reviewNote = optionalStringField(request.data, "reviewNote", {
    maxLength: 500,
  });

  const requestRef = db.collection("contribution_withdraw_requests").doc(requestId);
  const nextStatus: WithdrawStatus =
    decision === "approve" ? "approved" : "rejected";

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Withdrawal request not found.");
    }
    const data = snapshot.data() ?? {};
    assertSameOrg(user, data.orgId);
    if (data.status !== "pending") {
      throw new HttpsError(
        "failed-precondition",
        "Only pending withdrawal requests can be reviewed.",
      );
    }
    transaction.update(requestRef, {
      status: nextStatus,
      reviewNote,
      reviewedAt: FieldValue.serverTimestamp(),
      reviewedBy: user.uid,
      reviewedByName: user.profile.fullName,
    });
    writeAuditLog(user, decision === "approve"
          ? "contribution_withdrawal.approved"
          : "contribution_withdrawal.rejected", requestRef.path, { requestId, decision, reviewNote }, transaction);
  });

  return { ok: true, requestId, status: nextStatus };
});

export const recordContributionPayout = onCall(async (request) => {
  const user = await requireActiveUser(request, ["admin"]);
  const requestId = stringField(request.data, "requestId", { maxLength: 160 });
  const paymentMethod = stringField(request.data, "paymentMethod", {
    maxLength: 120,
  });
  const reference = optionalStringField(request.data, "reference", {
    maxLength: 160,
  });
  const note = optionalStringField(request.data, "note", { maxLength: 500 });

  const requestRef = db.collection("contribution_withdraw_requests").doc(requestId);
  const payoutRef = db.collection("contributions").doc();

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Withdrawal request not found.");
    }
    const data = snapshot.data() ?? {};
    assertSameOrg(user, data.orgId);
    if (data.status !== "approved") {
      throw new HttpsError(
        "failed-precondition",
        "Approve the withdrawal request before recording a payout.",
      );
    }

    const poolRef = db.collection("contribution_pools").doc(String(data.poolId));
    const poolSnap = await transaction.get(poolRef);
    if (!poolSnap.exists) {
      throw new HttpsError("not-found", "Contribution pool not found.");
    }
    assertSameOrg(user, poolSnap.data()?.orgId);

    const amount = typeof data.amount === "number" ? data.amount : 0;
    if (amount <= 0) {
      throw new HttpsError("failed-precondition", "Withdrawal amount is invalid.");
    }

    const entryType: ContributionEntryType = "payout";
    transaction.set(payoutRef, {
      entryId: payoutRef.id,
      orgId: user.profile.orgId,
      memberId: data.memberId,
      poolId: data.poolId,
      type: entryType,
      label: "Withdrawal payout",
      amount,
      paymentMethod,
      reference: reference || null,
      note,
      withdrawRequestId: requestId,
      ...actorFields(user),
      createdAt: FieldValue.serverTimestamp(),
      paidAt: FieldValue.serverTimestamp(),
    });
    transaction.update(requestRef, {
      status: "paid" satisfies WithdrawStatus,
      paidAt: FieldValue.serverTimestamp(),
      payoutEntryId: payoutRef.id,
      paidBy: user.uid,
    });
    transaction.update(poolRef, {
      totalWithdrawn: FieldValue.increment(amount),
    });
    writeAuditLog(user, "contribution_payout.recorded", payoutRef.path, {
        requestId,
        payoutEntryId: payoutRef.id,
        memberId: data.memberId,
        amount,
      }, transaction);
  });

  return { ok: true, requestId, payoutEntryId: payoutRef.id };
});

/**
 * Reverses a member's contribution, refunding it at the gateway first.
 *
 * The charge side has had `finance.ts::reversePayment` since gateway payments
 * shipped; contributions had no equivalent, so a self-serve pool contribution
 * could be taken but never given back from inside the app.
 */
export const reverseContribution = onCall(
  { secrets: [stripeSecretKey] },
  async (request) => {
    const user = await requireActiveUser(request, ["admin"]);
    const entryId = stringField(request.data, "entryId", { maxLength: 160 });
    const note = optionalStringField(request.data, "note", { maxLength: 500 });
    // Only meaningful for Paystack, where the refund is made by hand.
    const refundedExternally =
      recordFromData(request.data).refundedExternally === true;

    const entryRef = db.collection("contributions").doc(entryId);
    const entrySnapshot = await entryRef.get();
    if (!entrySnapshot.exists) {
      throw new HttpsError("not-found", "Contribution not found.");
    }
    const entry = entrySnapshot.data() ?? {};
    assertSameOrg(user, entry.orgId);

    // Refund before touching the pool, exactly as reversePayment does: if the
    // refund fails the totals must stay put, or the pool shrinks while the
    // member's money is still sitting with the provider.
    //
    // `reference` holds the gateway's own id (the Stripe PaymentIntent);
    // `paymentIntentId` is Tiwani's own payment_intents doc id.
    // Admin-recorded cash contributions have neither and skip this entirely.
    let refundId: string | null = null;
    if (entry.provider === "stripe" && typeof entry.reference === "string") {
      let refund;
      try {
        refund = await getStripeClient().refunds.create({
          payment_intent: entry.reference,
        });
      } catch (error) {
        throw new HttpsError(
          "failed-precondition",
          `Stripe could not refund this contribution: ${
            error instanceof Error ? error.message : "unknown error"
          }. The pool was not changed.`,
        );
      }
      if (refund.status !== "succeeded") {
        throw new HttpsError(
          "failed-precondition",
          `Stripe refund did not complete (status: ${refund.status ?? "unknown"}). ` +
            "The pool was not changed — check the Stripe Dashboard and try again.",
        );
      }
      refundId = refund.id;
    } else if (entry.provider === "paystack" && !refundedExternally) {
      // Paystack refunds are not automated anywhere in this codebase, so the
      // money can only have been returned by hand. Reversing the pool without
      // that having happened would leave the member short, so the admin has to
      // state plainly that they have already refunded it. Blocking outright
      // would be worse: it would leave no way to correct the ledger at all.
      throw new HttpsError(
        "failed-precondition",
        "Refund this contribution in the Paystack dashboard first, then reverse " +
          "it here confirming the refund has gone through.",
      );
    }

    const result = await reverseContributionEntry({
      entryRef,
      note,
      refundId,
      actor: { uid: user.uid, role: user.profile.role },
    });

    // Tell the member their money is on its way, and by when. Without this
    // the contribution simply disappears from their ledger and the only
    // signal left is their bank statement, days later.
    const channel: RefundChannel = refundId
      ? "stripe"
      : entry.provider === "paystack" && refundedExternally
        ? "paystack"
        : "manual";
    const noticeBody = refundNoticeBody({
      amount: formatNotificationCurrency(result.amount),
      channel,
      label: result.label,
      refundedAt: new Date(),
    });
    if (noticeBody && result.memberId) {
      await publishOrgAnnouncement({
        orgId: user.profile.orgId,
        memberUid: result.memberId,
        type: "finance",
        title: "Contribution refunded",
        body: noticeBody,
        relatedDocId: result.entryId,
        sentBy: user.uid,
        target: { route: "my_contributions" },
      });
    }

    return {
      ok: true,
      ...result,
      refunded: refundId !== null,
      refundedExternally: refundId === null && refundedExternally,
    };
  },
);
