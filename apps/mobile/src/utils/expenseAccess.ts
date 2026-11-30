import {
  ExpenseRequest,
  ExpenseSettings,
  ExpenseStatus,
} from '../types/expense';

/**
 * Which action a given person may take on a given request.
 *
 * These are display decisions: the backend re-checks all of it inside a
 * transaction, and is the thing that actually protects the money. Keeping them
 * here as pure functions means the screens stay free of branching and the
 * rules can be tested without rendering anything.
 */

export const EXPENSE_STATUS_LABELS: Record<ExpenseStatus, string> = {
  draft: 'DRAFT',
  pending_approval: 'AWAITING APPROVAL',
  approved_awaiting_payment: 'AWAITING PAYMENT',
  on_hold: 'ON HOLD',
  paid: 'PAID',
  rejected: 'REJECTED',
  cancelled: 'CANCELLED',
};

export const isOpenExpense = (status: ExpenseStatus): boolean =>
  status !== 'paid' && status !== 'cancelled';

export const stepTitle = (
  settings: ExpenseSettings | null,
  step: number | null,
): string | null => {
  if (!settings || step == null) {
    return null;
  }
  return settings.approvalChain.find((entry) => entry.step === step)?.title ?? null;
};

/**
 * Nobody approves their own expense, whatever office they hold. The originator
 * is excluded here exactly as the backend excludes them, so the button is
 * never shown to someone the server would refuse.
 */
export const canReviewExpense = (
  expense: ExpenseRequest,
  settings: ExpenseSettings | null,
  uid: string | null,
): boolean => {
  if (!settings || !uid || expense.status !== 'pending_approval') {
    return false;
  }
  if (expense.memberId === uid) {
    return false;
  }
  const step = settings.approvalChain.find(
    (entry) => entry.step === expense.currentStep,
  );
  return Boolean(step?.approverUids.includes(uid));
};

export const isTreasurer = (
  settings: ExpenseSettings | null,
  uid: string | null,
): boolean => Boolean(settings && uid && settings.treasurerUids.includes(uid));

export const canPayExpense = (
  expense: ExpenseRequest,
  settings: ExpenseSettings | null,
  uid: string | null,
): boolean =>
  expense.status === 'approved_awaiting_payment' && isTreasurer(settings, uid);

export const canHoldExpense = canPayExpense;

export const canReleaseExpense = (
  expense: ExpenseRequest,
  settings: ExpenseSettings | null,
  uid: string | null,
): boolean => expense.status === 'on_hold' && isTreasurer(settings, uid);

export const canCancelExpense = (
  expense: ExpenseRequest,
  uid: string | null,
  isAdminUser: boolean,
): boolean =>
  isOpenExpense(expense.status) && (expense.memberId === uid || isAdminUser);

/** Only the claimant may correct and send a rejected request again. */
export const canResubmitExpense = (
  expense: ExpenseRequest,
  uid: string | null,
): boolean =>
  (expense.status === 'rejected' || expense.status === 'draft') &&
  expense.memberId === uid;

/**
 * A claim with no receipt is payable but is the weak case, so every surface
 * that lists it has to say so rather than let it pass unremarked.
 */
export const needsEvidenceWarning = (expense: ExpenseRequest): boolean =>
  !expense.hasPurchaseEvidence && isOpenExpense(expense.status);

export interface ExpenseBuckets {
  awaitingMe: ExpenseRequest[];
  mine: ExpenseRequest[];
  all: ExpenseRequest[];
}

export const bucketExpenses = (
  expenses: ExpenseRequest[],
  settings: ExpenseSettings | null,
  uid: string | null,
  isAdminUser: boolean,
): ExpenseBuckets => ({
  awaitingMe: expenses.filter(
    (expense) =>
      canReviewExpense(expense, settings, uid) ||
      canPayExpense(expense, settings, uid),
  ),
  mine: expenses.filter((expense) => expense.memberId === uid),
  all:
    isAdminUser || isTreasurer(settings, uid)
      ? expenses
      : expenses.filter(
          (expense) =>
            expense.memberId === uid ||
            canReviewExpense(expense, settings, uid),
        ),
});
