import {
  ApprovalStep,
  EvidenceKind,
  ExpenseApproval,
  ExpenseCategory,
  ExpenseEvidence,
  ExpensePayment,
  ExpenseRequest,
  ExpenseSettings,
  ExpenseStatus,
  SelfApprovalPolicy,
} from '../../types/expense';
import {
  RawRecord,
  asNullableDate,
  asNullableString,
  asNumber,
  asStringArray,
  requiredNumber,
  requiredString,
} from './shared';

/**
 * Tolerant enum read. `requiredEnum` throws, which is right for a write path
 * but wrong here: one unrecognised status written by a newer client would
 * blow up the entire list instead of showing one odd row.
 */
const enumOr = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T => (typeof value === 'string' && allowed.includes(value as T) ? (value as T) : fallback);

const statuses: ExpenseStatus[] = [
  'draft',
  'pending_approval',
  'approved_awaiting_payment',
  'on_hold',
  'paid',
  'rejected',
  'cancelled',
];

const categories: ExpenseCategory[] = [
  'venue',
  'catering',
  'equipment',
  'transport',
  'printing',
  'donation',
  'utilities',
  'professional_fees',
  'other',
];

const evidenceKinds: EvidenceKind[] = ['purchase', 'instruction'];

const asRecord = (value: unknown): RawRecord =>
  value && typeof value === 'object' ? (value as RawRecord) : {};

const evidenceFromRecord = (value: unknown): ExpenseEvidence | null => {
  const record = asRecord(value);
  const kind = String(record.kind ?? '');
  if (!evidenceKinds.includes(kind as EvidenceKind)) {
    return null;
  }
  const storagePath = asNullableString(record.storagePath);
  if (!storagePath) {
    return null;
  }
  return {
    kind: kind as EvidenceKind,
    storagePath,
    fileName: asNullableString(record.fileName) ?? 'attachment',
    contentType: asNullableString(record.contentType) ?? 'application/octet-stream',
  };
};

const approvalFromRecord = (value: unknown): ExpenseApproval | null => {
  const record = asRecord(value);
  const decision = String(record.decision ?? '');
  if (decision !== 'approved' && decision !== 'rejected' && decision !== 'skipped') {
    return null;
  }
  return {
    step: asNumber(record.step),
    title: asNullableString(record.title) ?? 'Approver',
    byUid: asNullableString(record.byUid) ?? '',
    byName: asNullableString(record.byName) ?? 'Someone',
    decision,
    reason: asNullableString(record.reason),
    at: asNullableDate(record.at, 'at'),
    revision: asNumber(record.revision),
  };
};

const paymentFromRecord = (value: unknown): ExpensePayment | null => {
  const record = asRecord(value);
  const reference = asNullableString(record.reference);
  if (!reference) {
    return null;
  }
  return {
    paidByUid: asNullableString(record.paidByUid) ?? '',
    paidByName: asNullableString(record.paidByName) ?? 'Treasurer',
    paidAt: asNullableDate(record.paidAt, 'paidAt'),
    method: asNullableString(record.method) ?? '',
    reference,
    note: asNullableString(record.note) ?? '',
  };
};

export const expenseRequestFromRecord = (record: RawRecord): ExpenseRequest => {
  const evidence = Array.isArray(record.evidence)
    ? record.evidence
        .map(evidenceFromRecord)
        .filter((item): item is ExpenseEvidence => item !== null)
    : [];
  const rejectionRecord = asRecord(record.rejection);
  const holdRecord = asRecord(record.hold);

  return {
    id: requiredString(record, 'id'),
    orgId: requiredString(record, 'orgId'),
    memberId: requiredString(record, 'memberId'),
    memberName: asNullableString(record.memberName) ?? 'A member',
    title: asNullableString(record.title) ?? 'Expense',
    category: enumOr(record.category, categories, 'other'),
    amount: requiredNumber(record, 'amount'),
    spentAt: asNullableDate(record.spentAt, 'spentAt'),
    description: asNullableString(record.description) ?? '',
    evidence,
    // Trust the stored flag where present, but fall back to the evidence
    // itself so an older row never looks better than it is.
    hasPurchaseEvidence:
      typeof record.hasPurchaseEvidence === 'boolean'
        ? record.hasPurchaseEvidence
        : evidence.some((item) => item.kind === 'purchase'),
    noPurchaseEvidenceReason: asNullableString(record.noPurchaseEvidenceReason),
    status: enumOr(record.status, statuses, 'draft'),
    currentStep:
      typeof record.currentStep === 'number' ? record.currentStep : null,
    revision: asNumber(record.revision),
    approvals: Array.isArray(record.approvals)
      ? record.approvals
          .map(approvalFromRecord)
          .filter((item): item is ExpenseApproval => item !== null)
      : [],
    rejection: asNullableString(rejectionRecord.reason)
      ? {
          step: asNumber(rejectionRecord.step),
          byUid: asNullableString(rejectionRecord.byUid) ?? '',
          byName: asNullableString(rejectionRecord.byName) ?? 'An approver',
          reason: asNullableString(rejectionRecord.reason) ?? '',
          at: asNullableDate(rejectionRecord.at, 'at'),
        }
      : null,
    hold: asNullableString(holdRecord.reason)
      ? {
          byUid: asNullableString(holdRecord.byUid) ?? '',
          byName: asNullableString(holdRecord.byName) ?? 'The treasurer',
          reason: asNullableString(holdRecord.reason) ?? '',
          at: asNullableDate(holdRecord.at, 'at'),
        }
      : null,
    payment: paymentFromRecord(record.payment),
    createdAt: asNullableDate(record.createdAt, 'createdAt'),
    updatedAt: asNullableDate(record.updatedAt, 'updatedAt'),
  };
};

const approvalStepFromRecord = (value: unknown, index: number): ApprovalStep => {
  const record = asRecord(value);
  return {
    step: typeof record.step === 'number' ? record.step : index + 1,
    title: asNullableString(record.title) ?? `Approver ${index + 1}`,
    approverUids: asStringArray(record.approverUids, 'approverUids'),
  };
};

export const expenseSettingsFromRecord = (record: RawRecord): ExpenseSettings => {
  const expense = asRecord(record.expense);
  const approvalChain = Array.isArray(expense.approvalChain)
    ? expense.approvalChain
        .map(approvalStepFromRecord)
        .sort((a, b) => a.step - b.step)
    : [];
  const policy = String(expense.selfApprovalPolicy ?? 'block');

  return {
    enabled: expense.enabled === true,
    approvalChain,
    treasurerUids: asStringArray(expense.treasurerUids, 'treasurerUids'),
    selfApprovalPolicy: (policy === 'skip_step'
      ? 'skip_step'
      : 'block') as SelfApprovalPolicy,
    officerUids: asStringArray(expense.officerUids, 'officerUids'),
  };
};
