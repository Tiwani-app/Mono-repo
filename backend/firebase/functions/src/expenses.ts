/**
 * Expense reimbursement callables.
 *
 * These own the domain rules: who may act, which transition is legal, and what
 * must be true before association money moves. The mechanics they lean on live
 * in `expenseService.ts`, and the decisions they make are implemented as pure
 * functions in `expenseWorkflow.ts` so they can be tested without an emulator.
 *
 * Every write runs in a transaction that re-reads the request and re-checks
 * its status and step. Two approvers tapping at the same moment must not both
 * advance the chain.
 */
import { FieldValue } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { writeAuditLog } from "./audit";
import { assertSameOrg, requireActiveUser } from "./authz";
import { db } from "./firebase";
import {
  EXPENSE_COLLECTION,
  arrivalNotices,
  cancellationNotice,
  expenseRef,
  holdNotice,
  loadExpenseSettings,
  paidNotice,
  progressNotice,
  readyForPaymentNotices,
  releaseNotice,
  rejectionNotice,
  sendExpenseNotices,
} from "./expenseService";
import {
  EXPENSE_CATEGORIES,
  EVIDENCE_KINDS,
  EvidenceInput,
  ExpenseCategory,
  ExpenseSettings,
  ExpenseStatus,
  ExpenseWorkflowError,
  assertPaymentDetails,
  assertTransition,
  assertUsableChain,
  canReviewStep,
  isTreasurer,
  placeFrom,
  stepAt,
  validateEvidence,
} from "./expenseWorkflow";
import { AuthenticatedUser } from "./types";
import {
  optionalStringField,
  positiveAmountField,
  recordFromData,
  stringField,
} from "./validation";

/** Workflow errors carry the right Firebase code, so surface them as-is. */
const asHttpsError = (error: unknown): never => {
  if (error instanceof ExpenseWorkflowError) {
    throw new HttpsError(error.code, error.message);
  }
  throw error;
};

const run = async <T>(work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    return asHttpsError(error);
  }
};

const evidenceField = (data: unknown): EvidenceInput[] => {
  const raw = recordFromData(data).evidence;
  if (!Array.isArray(raw)) {
    return [];
  }
  if (raw.length > 10) {
    throw new HttpsError("invalid-argument", "Attach at most ten files to one request.");
  }
  return raw.map((entry) => {
    const item = recordFromData(entry);
    const kind = String(item.kind ?? "");
    if (!EVIDENCE_KINDS.includes(kind as EvidenceInput["kind"])) {
      throw new HttpsError("invalid-argument", "Unrecognised evidence type.");
    }
    return {
      kind: kind as EvidenceInput["kind"],
      storagePath: String(item.storagePath ?? "").trim(),
      fileName: String(item.fileName ?? "").trim() || "attachment",
      contentType: String(item.contentType ?? "").trim() || "application/octet-stream",
    };
  });
};

const categoryField = (data: unknown): ExpenseCategory => {
  const value = stringField(data, "category", { maxLength: 40 });
  if (!EXPENSE_CATEGORIES.includes(value as ExpenseCategory)) {
    throw new HttpsError("invalid-argument", "Choose a category from the list.");
  }
  return value as ExpenseCategory;
};

const requiredDateField = (data: unknown, field: string): Date => {
  const value = recordFromData(data)[field];
  const parsed =
    typeof value === "string" || typeof value === "number" ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) {
    throw new HttpsError("invalid-argument", `Enter a valid ${field}.`);
  }
  return parsed;
};

const noticeContext = (data: FirebaseFirestore.DocumentData, settings: ExpenseSettings) => ({
  amount: typeof data.amount === "number" ? data.amount : 0,
  title: String(data.title ?? "this expense"),
  memberName: String(data.memberName ?? "A member"),
  settings,
});

const statusOf = (data: FirebaseFirestore.DocumentData): ExpenseStatus =>
  String(data.status ?? "draft") as ExpenseStatus;

const actorFields = (user: AuthenticatedUser) => ({
  byUid: user.uid,
  byName: user.profile.fullName,
});

/* ------------------------------------------------------------- submit */

export const submitExpenseRequest = onCall(async (request) =>
  run(async () => {
    const user = await requireActiveUser(request);
    const settings = await loadExpenseSettings(user.profile.orgId);
    assertUsableChain(settings);

    const requestId = optionalStringField(request.data, "requestId", { maxLength: 160 });
    const title = stringField(request.data, "title", { maxLength: 160 });
    const category = categoryField(request.data);
    const amount = positiveAmountField(request.data, "amount");
    const spentAt = requiredDateField(request.data, "spentAt");
    const description = optionalStringField(request.data, "description", { maxLength: 2000 });
    const noPurchaseEvidenceReason = optionalStringField(
      request.data,
      "noPurchaseEvidenceReason",
      { maxLength: 500 },
    );
    const evidence = evidenceField(request.data);

    if (spentAt.getTime() > Date.now()) {
      throw new HttpsError("invalid-argument", "The date spent cannot be in the future.");
    }

    // The evidence rule is enforced here, not only on the form. A form-only
    // check is bypassed by calling the callable directly, and this is the
    // control that decides whether money can leave the association.
    validateEvidence(evidence, noPurchaseEvidenceReason);

    const placement = placeFrom(settings, 1, user.uid);
    const ref = requestId ? expenseRef(requestId) : db.collection(EXPENSE_COLLECTION).doc();
    const now = FieldValue.serverTimestamp();
    const skippedApprovals = placement.skipped.map((skip) => ({
      step: skip.step,
      title: skip.title,
      byUid: user.uid,
      byName: user.profile.fullName,
      decision: "skipped" as const,
      reason: skip.reason,
      at: new Date(),
    }));

    const resubmitted = await db.runTransaction(async (transaction) => {
      const snapshot = requestId ? await transaction.get(ref) : null;

      if (snapshot?.exists) {
        const data = snapshot.data() ?? {};
        assertSameOrg(user, data.orgId);
        if (data.memberId !== user.uid) {
          throw new HttpsError("permission-denied", "This is not your expense request.");
        }
        const current = statusOf(data);
        if (current !== "draft" && current !== "rejected") {
          throw new HttpsError(
            "failed-precondition",
            "Only a draft or a rejected request can be submitted.",
          );
        }
        assertTransition(current, placement.status);

        const revision = (typeof data.revision === "number" ? data.revision : 0) + 1;
        transaction.update(ref, {
          title,
          category,
          amount,
          spentAt,
          description,
          evidence,
          noPurchaseEvidenceReason: noPurchaseEvidenceReason || null,
          hasPurchaseEvidence: evidence.some((item) => item.kind === "purchase"),
          status: placement.status,
          currentStep: placement.currentStep,
          revision,
          rejection: null,
          // Append-only: a resubmission keeps every earlier decision so the
          // audit history stays whole, as requirement 5 asks.
          approvals: FieldValue.arrayUnion(
            ...skippedApprovals.map((entry) => ({ ...entry, revision })),
          ),
          updatedAt: now,
        });
        writeAuditLog(
          user,
          "expense.resubmitted",
          ref.path,
          { requestId: ref.id, amount, revision },
          transaction,
        );
        return true;
      }

      if (requestId) {
        throw new HttpsError("not-found", "Expense request not found.");
      }

      transaction.set(ref, {
        requestId: ref.id,
        orgId: user.profile.orgId,
        memberId: user.uid,
        memberName: user.profile.fullName,
        title,
        category,
        amount,
        spentAt,
        description,
        evidence,
        noPurchaseEvidenceReason: noPurchaseEvidenceReason || null,
        hasPurchaseEvidence: evidence.some((item) => item.kind === "purchase"),
        status: placement.status,
        currentStep: placement.currentStep,
        revision: 0,
        approvals: skippedApprovals.map((entry) => ({ ...entry, revision: 0 })),
        rejection: null,
        hold: null,
        payment: null,
        createdAt: now,
        updatedAt: now,
      });
      writeAuditLog(
        user,
        "expense.submitted",
        ref.path,
        { requestId: ref.id, amount, category },
        transaction,
      );
      return false;
    });

    const context = {
      amount,
      title,
      memberName: user.profile.fullName,
      settings,
    };
    await sendExpenseNotices(
      user.profile.orgId,
      ref.id,
      placement.status === "pending_approval" && placement.currentStep
        ? arrivalNotices(context, placement.currentStep, user.uid, resubmitted)
        : readyForPaymentNotices(context, user.uid),
      user.uid,
    );

    return { ok: true, requestId: ref.id, status: placement.status };
  }),
);

/* ------------------------------------------------------------- review */

export const reviewExpenseRequest = onCall(async (request) =>
  run(async () => {
    const user = await requireActiveUser(request);
    const requestId = stringField(request.data, "requestId", { maxLength: 160 });
    const decision = stringField(request.data, "decision", { maxLength: 20 });
    if (decision !== "approve" && decision !== "reject") {
      throw new HttpsError("invalid-argument", 'Decision must be "approve" or "reject".');
    }
    const reason = optionalStringField(request.data, "reason", { maxLength: 500 });
    if (decision === "reject" && !reason.trim()) {
      throw new HttpsError("invalid-argument", "Give a reason so the member can correct it.");
    }

    const settings = await loadExpenseSettings(user.profile.orgId);
    const ref = expenseRef(requestId);

    const outcome = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) {
        throw new HttpsError("not-found", "Expense request not found.");
      }
      const data = snapshot.data() ?? {};
      assertSameOrg(user, data.orgId);

      const current = statusOf(data);
      if (current !== "pending_approval") {
        throw new HttpsError(
          "failed-precondition",
          "This request is not waiting for approval.",
        );
      }
      const step = typeof data.currentStep === "number" ? data.currentStep : 0;
      const originatorUid = String(data.memberId ?? "");

      if (!canReviewStep(settings, step, user.uid, originatorUid)) {
        throw new HttpsError(
          "permission-denied",
          "This request is not waiting on you, or it is your own expense.",
        );
      }

      const revision = typeof data.revision === "number" ? data.revision : 0;
      const title = stepAt(settings, step)?.title ?? `Approver ${step}`;
      const entry = {
        step,
        title,
        ...actorFields(user),
        decision: decision === "approve" ? "approved" : "rejected",
        reason: reason || null,
        at: new Date(),
        revision,
      };

      if (decision === "reject") {
        assertTransition(current, "rejected");
        transaction.update(ref, {
          status: "rejected",
          currentStep: null,
          approvals: FieldValue.arrayUnion(entry),
          rejection: { step, ...actorFields(user), reason, at: new Date() },
          updatedAt: FieldValue.serverTimestamp(),
        });
        writeAuditLog(user, "expense.rejected", ref.path, { requestId, step, reason }, transaction);
        return { kind: "rejected" as const, data, step };
      }

      const placement = placeFrom(settings, step + 1, originatorUid);
      assertTransition(current, placement.status);
      const skippedEntries = placement.skipped.map((skip) => ({
        step: skip.step,
        title: skip.title,
        byUid: user.uid,
        byName: user.profile.fullName,
        decision: "skipped" as const,
        reason: skip.reason,
        at: new Date(),
        revision,
      }));

      transaction.update(ref, {
        status: placement.status,
        currentStep: placement.currentStep,
        approvals: FieldValue.arrayUnion(entry, ...skippedEntries),
        updatedAt: FieldValue.serverTimestamp(),
      });
      writeAuditLog(
        user,
        "expense.approved",
        ref.path,
        { requestId, step, nextStatus: placement.status },
        transaction,
      );
      return { kind: "approved" as const, data, placement, step };
    });

    const context = noticeContext(outcome.data, settings);
    const originatorUid = String(outcome.data.memberId ?? "");

    if (outcome.kind === "rejected") {
      await sendExpenseNotices(
        user.profile.orgId,
        requestId,
        [rejectionNotice(context, originatorUid, user.profile.fullName, reason)],
        user.uid,
      );
      return { ok: true, requestId, status: "rejected" };
    }

    const { placement } = outcome;
    if (placement.status === "pending_approval" && placement.currentStep) {
      const nextTitle = stepAt(settings, placement.currentStep)?.title ?? "the next approver";
      await sendExpenseNotices(
        user.profile.orgId,
        requestId,
        [
          progressNotice(context, originatorUid, user.profile.fullName, nextTitle),
          ...arrivalNotices(context, placement.currentStep, originatorUid, false),
        ],
        user.uid,
      );
    } else {
      await sendExpenseNotices(
        user.profile.orgId,
        requestId,
        readyForPaymentNotices(context, originatorUid),
        user.uid,
      );
    }

    return { ok: true, requestId, status: placement.status };
  }),
);

/* ---------------------------------------------------- treasurer actions */

/** Shared shape for hold, release and pay: all three are treasurer-only. */
const treasurerAction = async (
  request: Parameters<Parameters<typeof onCall>[0]>[0],
  to: ExpenseStatus,
  apply: (args: {
    user: AuthenticatedUser;
    data: FirebaseFirestore.DocumentData;
    ref: FirebaseFirestore.DocumentReference;
    transaction: FirebaseFirestore.Transaction;
  }) => void,
) => {
  const user = await requireActiveUser(request);
  const requestId = stringField(request.data, "requestId", { maxLength: 160 });
  const settings = await loadExpenseSettings(user.profile.orgId);
  if (!isTreasurer(settings, user.uid)) {
    throw new HttpsError("permission-denied", "Only the treasurer can do this.");
  }
  const ref = expenseRef(requestId);

  const data = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "Expense request not found.");
    }
    const current = snapshot.data() ?? {};
    assertSameOrg(user, current.orgId);
    assertTransition(statusOf(current), to);
    apply({ user, data: current, ref, transaction });
    return current;
  });

  return { user, settings, requestId, data };
};

export const holdExpenseRequest = onCall(async (request) =>
  run(async () => {
    const reason = stringField(request.data, "reason", { maxLength: 500 });
    const { user, settings, requestId, data } = await treasurerAction(
      request,
      "on_hold",
      ({ user: actor, ref, transaction }) => {
        transaction.update(ref, {
          status: "on_hold",
          hold: { ...actorFields(actor), reason, at: new Date() },
          updatedAt: FieldValue.serverTimestamp(),
        });
        writeAuditLog(actor, "expense.held", ref.path, { reason }, transaction);
      },
    );

    await sendExpenseNotices(
      user.profile.orgId,
      requestId,
      [holdNotice(noticeContext(data, settings), String(data.memberId ?? ""), reason)],
      user.uid,
    );
    return { ok: true, requestId, status: "on_hold" };
  }),
);

export const releaseExpenseRequest = onCall(async (request) =>
  run(async () => {
    const { user, settings, requestId, data } = await treasurerAction(
      request,
      "approved_awaiting_payment",
      ({ user: actor, ref, transaction }) => {
        transaction.update(ref, {
          status: "approved_awaiting_payment",
          hold: null,
          updatedAt: FieldValue.serverTimestamp(),
        });
        writeAuditLog(actor, "expense.released", ref.path, {}, transaction);
      },
    );

    await sendExpenseNotices(
      user.profile.orgId,
      requestId,
      [releaseNotice(noticeContext(data, settings), String(data.memberId ?? ""))],
      user.uid,
    );
    return { ok: true, requestId, status: "approved_awaiting_payment" };
  }),
);

export const markExpenseRequestPaid = onCall(async (request) =>
  run(async () => {
    const paidAt = requiredDateField(request.data, "paidAt");
    const method = stringField(request.data, "method", { maxLength: 120 });
    const reference = stringField(request.data, "reference", { maxLength: 160 });
    const note = optionalStringField(request.data, "note", { maxLength: 500 });
    assertPaymentDetails({ paidAt, method, reference });

    const { user, settings, requestId, data } = await treasurerAction(
      request,
      "paid",
      ({ user: actor, ref, transaction }) => {
        transaction.update(ref, {
          status: "paid",
          payment: {
            paidByUid: actor.uid,
            paidByName: actor.profile.fullName,
            paidAt,
            method,
            reference,
            note,
          },
          updatedAt: FieldValue.serverTimestamp(),
        });
        writeAuditLog(
          actor,
          "expense.paid",
          ref.path,
          { requestId: ref.id, method, reference },
          transaction,
        );
      },
    );

    await sendExpenseNotices(
      user.profile.orgId,
      requestId,
      [
        paidNotice(noticeContext(data, settings), String(data.memberId ?? ""), {
          paidAt,
          method,
          reference,
        }),
      ],
      user.uid,
    );
    return { ok: true, requestId, status: "paid" };
  }),
);

/* ------------------------------------------------------------- cancel */

export const cancelExpenseRequest = onCall(async (request) =>
  run(async () => {
    const user = await requireActiveUser(request);
    const requestId = stringField(request.data, "requestId", { maxLength: 160 });
    const settings = await loadExpenseSettings(user.profile.orgId);
    const ref = expenseRef(requestId);

    const data = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) {
        throw new HttpsError("not-found", "Expense request not found.");
      }
      const current = snapshot.data() ?? {};
      assertSameOrg(user, current.orgId);
      const isOwner = current.memberId === user.uid;
      if (!isOwner && user.profile.role !== "admin") {
        throw new HttpsError("permission-denied", "You cannot cancel this request.");
      }
      assertTransition(statusOf(current), "cancelled");
      transaction.update(ref, {
        status: "cancelled",
        currentStep: null,
        cancelledBy: { ...actorFields(user), at: new Date() },
        updatedAt: FieldValue.serverTimestamp(),
      });
      writeAuditLog(user, "expense.cancelled", ref.path, { requestId }, transaction);
      return current;
    });

    const notice = cancellationNotice(
      noticeContext(data, settings),
      String(data.memberId ?? ""),
      user.profile.fullName,
      data.memberId !== user.uid,
    );
    if (notice) {
      await sendExpenseNotices(user.profile.orgId, requestId, [notice], user.uid);
    }
    return { ok: true, requestId, status: "cancelled" };
  }),
);

/* ----------------------------------------------------------- settings */

export const updateExpenseSettings = onCall(async (request) =>
  run(async () => {
    const user = await requireActiveUser(request, ["admin"]);
    const data = recordFromData(request.data);

    const chain = Array.isArray(data.approvalChain) ? data.approvalChain : [];
    if (chain.length > 5) {
      throw new HttpsError("invalid-argument", "An approval chain can have at most five steps.");
    }

    const approvalChain = chain.map((entry, index) => {
      const step = recordFromData(entry);
      return {
        step: index + 1,
        title: String(step.title ?? "").trim() || `Approver ${index + 1}`,
        approverUids: Array.isArray(step.approverUids)
          ? step.approverUids.filter((uid): uid is string => typeof uid === "string")
          : [],
      };
    });
    const treasurerUids = Array.isArray(data.treasurerUids)
      ? data.treasurerUids.filter((uid): uid is string => typeof uid === "string")
      : [];

    const expense = {
      enabled: data.enabled === true,
      approvalChain,
      treasurerUids,
      selfApprovalPolicy: data.selfApprovalPolicy === "skip_step" ? "skip_step" : "block",
      /**
       * Flat list of everyone who may see the organisation's expenses, kept in
       * step with the chain above. Firestore rules cannot iterate the nested
       * `approverUids` arrays to find a uid, so the read rule matches on this
       * instead. It is derived, never edited directly - if the chain changes
       * and this does not, officers silently lose visibility.
       */
      officerUids: Array.from(
        new Set([...approvalChain.flatMap((step) => step.approverUids), ...treasurerUids]),
      ),
    };

    await db
      .collection("organisations")
      .doc(user.profile.orgId)
      .set({ expense }, { merge: true });
    await writeAuditLog(user, "expense.settings_updated", `organisations/${user.profile.orgId}`, {
      enabled: expense.enabled,
      steps: expense.approvalChain.length,
    });

    return { ok: true };
  }),
);
