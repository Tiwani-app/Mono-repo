/**
 * The operational mechanics the expense callables share: reading the
 * organisation's settings, and composing and sending the notices each
 * transition produces.
 *
 * The rules live in `expenseWorkflow.ts` (pure) and the orchestration in
 * `expenses.ts` (callables). This file does the talking to Firestore and to
 * the notification helper, and nothing else decides anything here.
 */
import {
  formatNotificationCurrency,
  publishOrgAnnouncement,
} from "./activityNotifications";
import { db } from "./firebase";
import {
  ExpenseSettings,
  parseExpenseSettings,
  stepAt,
} from "./expenseWorkflow";

export const EXPENSE_COLLECTION = "expense_requests";

export const expenseRef = (requestId: string) =>
  db.collection(EXPENSE_COLLECTION).doc(requestId);

/** Reads `organisations/{orgId}.expense`. Absent document means "never configured". */
export const loadExpenseSettings = async (orgId: string): Promise<ExpenseSettings> => {
  const snapshot = await db.collection("organisations").doc(orgId).get();
  return parseExpenseSettings(snapshot.data()?.expense);
};

/* -------------------------------------------------------- notifications */

interface NoticeTarget {
  uid: string;
  title: string;
  body: string;
  /**
   * Set on notices that ask the recipient to do something. These bypass the
   * member's "finance" mute, because an approver who silenced finance would
   * otherwise never learn a claim is waiting on them and the claim would
   * stall with nobody at fault.
   */
  requiresAction?: boolean;
}

/**
 * Sends one notice per recipient.
 *
 * Every expense notice names one person's money, so each goes to a single uid
 * via `memberUid` rather than org-wide. Firestore rules already let a member
 * read an announcement addressed to their own uid, so this needs no rule
 * change - the same route the refund notices take.
 */
export const sendExpenseNotices = async (
  orgId: string,
  requestId: string,
  targets: NoticeTarget[],
  sentBy: string,
) => {
  const seen = new Set<string>();
  await Promise.all(
    targets
      .filter((target) => {
        if (!target.uid || seen.has(target.uid)) {
          return false;
        }
        seen.add(target.uid);
        return true;
      })
      .map((target) =>
        publishOrgAnnouncement({
          orgId,
          memberUid: target.uid,
          title: target.title,
          body: target.body,
          type: "finance",
          relatedDocId: requestId,
          sentBy,
          requiresAction: target.requiresAction === true,
        }),
      ),
  );
};

interface NoticeContext {
  amount: number;
  title: string;
  memberName: string;
  settings: ExpenseSettings;
}

/** Who to tell, and what to say, when a request arrives at a step. */
export const arrivalNotices = (
  context: NoticeContext,
  step: number,
  originatorUid: string,
  resubmitted: boolean,
): NoticeTarget[] => {
  const target = stepAt(context.settings, step);
  if (!target) {
    return [];
  }
  const money = formatNotificationCurrency(context.amount);
  return target.approverUids
    .filter((uid) => uid !== originatorUid)
    .map((uid) => ({
      uid,
      title: resubmitted ? "Expense resubmitted for approval" : "Expense needs your approval",
      body:
        `${context.memberName} is claiming ${money} for "${context.title}". ` +
        `It is waiting on you as ${target.title}.`,
      requiresAction: true,
    }));
};

/** Who to tell when every approval is in and the money can go out. */
export const readyForPaymentNotices = (
  context: NoticeContext,
  originatorUid: string,
): NoticeTarget[] => {
  const money = formatNotificationCurrency(context.amount);
  return [
    {
      uid: originatorUid,
      title: "Expense fully approved",
      body: `Your ${money} claim for "${context.title}" is approved and is now with the treasurer for payment.`,
    },
    ...context.settings.treasurerUids.map((uid) => ({
      uid,
      title: "Expense ready to pay",
      body: `${context.memberName}'s ${money} claim for "${context.title}" is approved and ready for payment.`,
      requiresAction: true,
    })),
  ];
};

export const progressNotice = (
  context: NoticeContext,
  originatorUid: string,
  approvedBy: string,
  nextStepTitle: string,
): NoticeTarget => ({
  uid: originatorUid,
  title: "Expense approved so far",
  body:
    `${approvedBy} approved your ${formatNotificationCurrency(context.amount)} claim for ` +
    `"${context.title}". It has moved on to ${nextStepTitle}.`,
});

export const rejectionNotice = (
  context: NoticeContext,
  originatorUid: string,
  rejectedBy: string,
  reason: string,
): NoticeTarget => ({
  uid: originatorUid,
  title: "Expense rejected",
  body:
    `${rejectedBy} rejected your ${formatNotificationCurrency(context.amount)} claim for ` +
    `"${context.title}". Reason: ${reason} You can correct it and send it again.`,
});

export const holdNotice = (
  context: NoticeContext,
  originatorUid: string,
  reason: string,
): NoticeTarget => ({
  uid: originatorUid,
  title: "Expense payment on hold",
  body:
    `Your approved ${formatNotificationCurrency(context.amount)} claim for "${context.title}" ` +
    `is on hold with the treasurer. Reason: ${reason} The approvals still stand.`,
});

export const releaseNotice = (
  context: NoticeContext,
  originatorUid: string,
): NoticeTarget => ({
  uid: originatorUid,
  title: "Expense back in the payment queue",
  body: `The hold on your ${formatNotificationCurrency(context.amount)} claim for "${context.title}" has been lifted.`,
});

export const paidNotice = (
  context: NoticeContext,
  originatorUid: string,
  payment: { paidAt: Date; method: string; reference: string },
): NoticeTarget => ({
  uid: originatorUid,
  title: "Expense paid",
  body:
    `Your ${formatNotificationCurrency(context.amount)} claim for "${context.title}" was paid on ` +
    `${payment.paidAt.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })} ` +
    `by ${payment.method}, reference ${payment.reference}.`,
});

export const cancellationNotice = (
  context: NoticeContext,
  originatorUid: string,
  cancelledByName: string,
  bySomeoneElse: boolean,
): NoticeTarget | null =>
  bySomeoneElse
    ? {
        uid: originatorUid,
        title: "Expense cancelled",
        body: `${cancelledByName} cancelled your ${formatNotificationCurrency(context.amount)} claim for "${context.title}".`,
      }
    : null;
