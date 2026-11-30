import { ExpenseRequest, ExpenseSettings, ExpenseStatus } from '../types/expense';
import {
  bucketExpenses,
  canCancelExpense,
  canPayExpense,
  canReleaseExpense,
  canResubmitExpense,
  canReviewExpense,
  needsEvidenceWarning,
  stepTitle,
} from '../utils/expenseAccess';

const CLAIMANT = 'uid-claimant';
const CHAIRMAN = 'uid-chairman';
const PRESIDENT = 'uid-president';
const TREASURER = 'uid-treasurer';
const BYSTANDER = 'uid-bystander';

const settings = (overrides: Partial<ExpenseSettings> = {}): ExpenseSettings => ({
  enabled: true,
  approvalChain: [
    { step: 1, title: 'Committee Chairman', approverUids: [CHAIRMAN] },
    { step: 2, title: 'President', approverUids: [PRESIDENT] },
  ],
  treasurerUids: [TREASURER],
  selfApprovalPolicy: 'block',
  officerUids: [CHAIRMAN, PRESIDENT, TREASURER],
  ...overrides,
});

const expense = (overrides: Partial<ExpenseRequest> = {}): ExpenseRequest => ({
  id: 'expense-1',
  orgId: 'org-1',
  memberId: CLAIMANT,
  memberName: 'Claimant',
  title: 'Chairs',
  category: 'equipment',
  amount: 5000,
  spentAt: new Date('2026-08-01T00:00:00.000Z'),
  description: '',
  evidence: [],
  hasPurchaseEvidence: true,
  noPurchaseEvidenceReason: null,
  status: 'pending_approval' as ExpenseStatus,
  currentStep: 1,
  revision: 0,
  approvals: [],
  rejection: null,
  hold: null,
  payment: null,
  createdAt: new Date('2026-08-01T00:00:00.000Z'),
  updatedAt: null,
  ...overrides,
});

describe('canReviewExpense', () => {
  it('lets the approver at the current step decide', () => {
    expect(canReviewExpense(expense(), settings(), CHAIRMAN)).toBe(true);
  });

  it('does not let the next step jump the queue', () => {
    expect(canReviewExpense(expense(), settings(), PRESIDENT)).toBe(false);
    expect(
      canReviewExpense(expense({ currentStep: 2 }), settings(), PRESIDENT),
    ).toBe(true);
  });

  it('never lets anybody approve their own claim', () => {
    const ownClaim = expense({ memberId: CHAIRMAN });
    expect(canReviewExpense(ownClaim, settings(), CHAIRMAN)).toBe(false);
  });

  it('refuses anyone outside the chain', () => {
    expect(canReviewExpense(expense(), settings(), BYSTANDER)).toBe(false);
    expect(canReviewExpense(expense(), settings(), null)).toBe(false);
    expect(canReviewExpense(expense(), null, CHAIRMAN)).toBe(false);
  });

  it('only applies while the claim is actually awaiting approval', () => {
    for (const status of ['paid', 'rejected', 'cancelled', 'on_hold'] as ExpenseStatus[]) {
      expect(canReviewExpense(expense({ status }), settings(), CHAIRMAN)).toBe(false);
    }
  });
});

describe('treasurer actions', () => {
  it('can pay or hold only once it is approved and awaiting payment', () => {
    const approved = expense({ status: 'approved_awaiting_payment', currentStep: null });
    expect(canPayExpense(approved, settings(), TREASURER)).toBe(true);
    expect(canPayExpense(approved, settings(), CHAIRMAN)).toBe(false);
    expect(canPayExpense(expense(), settings(), TREASURER)).toBe(false);
  });

  it('can release only what is on hold', () => {
    const held = expense({ status: 'on_hold', currentStep: null });
    expect(canReleaseExpense(held, settings(), TREASURER)).toBe(true);
    expect(canReleaseExpense(held, settings(), CHAIRMAN)).toBe(false);
  });

  it('cannot pay something on hold without releasing it first', () => {
    const held = expense({ status: 'on_hold', currentStep: null });
    expect(canPayExpense(held, settings(), TREASURER)).toBe(false);
  });
});

describe('cancel and resubmit', () => {
  it('lets the claimant or an admin cancel anything still open', () => {
    expect(canCancelExpense(expense(), CLAIMANT, false)).toBe(true);
    expect(canCancelExpense(expense(), BYSTANDER, true)).toBe(true);
    expect(canCancelExpense(expense(), BYSTANDER, false)).toBe(false);
  });

  it('refuses to cancel what is already finished', () => {
    for (const status of ['paid', 'cancelled'] as ExpenseStatus[]) {
      expect(canCancelExpense(expense({ status }), CLAIMANT, true)).toBe(false);
    }
  });

  it('only lets the claimant correct a rejected claim', () => {
    const rejected = expense({ status: 'rejected', currentStep: null });
    expect(canResubmitExpense(rejected, CLAIMANT)).toBe(true);
    expect(canResubmitExpense(rejected, CHAIRMAN)).toBe(false);
    expect(canResubmitExpense(expense(), CLAIMANT)).toBe(false);
  });
});

describe('needsEvidenceWarning', () => {
  it('flags an open claim with no receipt', () => {
    expect(needsEvidenceWarning(expense({ hasPurchaseEvidence: false }))).toBe(true);
  });

  it('says nothing when a receipt is attached', () => {
    expect(needsEvidenceWarning(expense())).toBe(false);
  });

  it('stops nagging once the claim is settled either way', () => {
    for (const status of ['paid', 'cancelled'] as ExpenseStatus[]) {
      expect(
        needsEvidenceWarning(expense({ hasPurchaseEvidence: false, status })),
      ).toBe(false);
    }
  });
});

describe('stepTitle', () => {
  it('names the office a claim is sitting with', () => {
    expect(stepTitle(settings(), 1)).toBe('Committee Chairman');
    expect(stepTitle(settings(), 2)).toBe('President');
  });

  it('is null when it is not waiting on anybody', () => {
    expect(stepTitle(settings(), null)).toBeNull();
    expect(stepTitle(null, 1)).toBeNull();
    expect(stepTitle(settings(), 9)).toBeNull();
  });
});

describe('bucketExpenses', () => {
  const mine = expense({ id: 'mine' });
  const awaitingChairman = expense({ id: 'awaiting', memberId: BYSTANDER });
  const toPay = expense({
    id: 'to-pay',
    memberId: BYSTANDER,
    status: 'approved_awaiting_payment',
    currentStep: null,
  });
  const all = [mine, awaitingChairman, toPay];

  it('puts what an approver must act on in front of them', () => {
    const buckets = bucketExpenses(all, settings(), CHAIRMAN, false);
    expect(buckets.awaitingMe.map((item) => item.id)).toEqual(['mine', 'awaiting']);
  });

  it('counts payment as something waiting on the treasurer', () => {
    const buckets = bucketExpenses(all, settings(), TREASURER, false);
    expect(buckets.awaitingMe.map((item) => item.id)).toEqual(['to-pay']);
  });

  it('shows a member only their own claims', () => {
    const buckets = bucketExpenses(all, settings(), CLAIMANT, false);
    expect(buckets.mine.map((item) => item.id)).toEqual(['mine']);
    expect(buckets.all.map((item) => item.id)).toEqual(['mine']);
  });

  it('shows admins and the treasurer everything', () => {
    expect(bucketExpenses(all, settings(), BYSTANDER, true).all).toHaveLength(3);
    expect(bucketExpenses(all, settings(), TREASURER, false).all).toHaveLength(3);
  });
});
