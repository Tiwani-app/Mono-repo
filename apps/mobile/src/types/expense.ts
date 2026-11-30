export type ExpenseStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved_awaiting_payment'
  | 'on_hold'
  | 'paid'
  | 'rejected'
  | 'cancelled';

export type EvidenceKind = 'purchase' | 'instruction';

export type ExpenseCategory =
  | 'venue'
  | 'catering'
  | 'equipment'
  | 'transport'
  | 'printing'
  | 'donation'
  | 'utilities'
  | 'professional_fees'
  | 'other';

export type SelfApprovalPolicy = 'block' | 'skip_step';

export interface ExpenseEvidence {
  kind: EvidenceKind;
  storagePath: string;
  fileName: string;
  contentType: string;
}

export interface ExpenseApproval {
  step: number;
  title: string;
  byUid: string;
  byName: string;
  decision: 'approved' | 'rejected' | 'skipped';
  reason: string | null;
  at: Date | null;
  revision: number;
}

export interface ExpensePayment {
  paidByUid: string;
  paidByName: string;
  paidAt: Date | null;
  method: string;
  reference: string;
  note: string;
}

export interface ExpenseRequest {
  id: string;
  orgId: string;
  memberId: string;
  memberName: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  spentAt: Date | null;
  description: string;
  evidence: ExpenseEvidence[];
  /** Denormalised so a list can badge the weak case without opening each row. */
  hasPurchaseEvidence: boolean;
  noPurchaseEvidenceReason: string | null;
  status: ExpenseStatus;
  currentStep: number | null;
  revision: number;
  approvals: ExpenseApproval[];
  rejection: {
    step: number;
    byUid: string;
    byName: string;
    reason: string;
    at: Date | null;
  } | null;
  hold: {
    byUid: string;
    byName: string;
    reason: string;
    at: Date | null;
  } | null;
  payment: ExpensePayment | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface ApprovalStep {
  step: number;
  title: string;
  approverUids: string[];
}

export interface ExpenseSettings {
  enabled: boolean;
  approvalChain: ApprovalStep[];
  treasurerUids: string[];
  selfApprovalPolicy: SelfApprovalPolicy;
  officerUids: string[];
}

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  venue: 'Venue',
  catering: 'Catering',
  equipment: 'Equipment',
  transport: 'Transport',
  printing: 'Printing',
  donation: 'Donation',
  utilities: 'Utilities',
  professional_fees: 'Professional fees',
  other: 'Other',
};
