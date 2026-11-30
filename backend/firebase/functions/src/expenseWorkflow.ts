/**
 * The expense workflow's decision-making, with no Firestore in it.
 *
 * Everything here is a pure function of its arguments so the rules that decide
 * whether association money moves can be tested directly, without an emulator
 * and without mocking the database. `expenseService.ts` does the reading and
 * writing; `expenses.ts` holds the callables.
 *
 * See docs/EXPENSE_MODULE.md for why the approval chain lives on the
 * organisation rather than on the Role union.
 */

export type ExpenseStatus =
  | "draft"
  | "pending_approval"
  | "approved_awaiting_payment"
  | "on_hold"
  | "paid"
  | "rejected"
  | "cancelled";

export type EvidenceKind = "purchase" | "instruction";

export const EVIDENCE_KINDS: readonly EvidenceKind[] = ["purchase", "instruction"];

export const EXPENSE_CATEGORIES = [
  "venue",
  "catering",
  "equipment",
  "transport",
  "printing",
  "donation",
  "utilities",
  "professional_fees",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type SelfApprovalPolicy = "block" | "skip_step";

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
}

export interface EvidenceInput {
  kind: EvidenceKind;
  storagePath: string;
  fileName: string;
  contentType: string;
}

export interface SkippedStep {
  step: number;
  title: string;
  reason: string;
}

/** Where a request lands after submission, or after a step is approved. */
export interface Placement {
  status: Extract<ExpenseStatus, "pending_approval" | "approved_awaiting_payment">;
  currentStep: number | null;
  skipped: SkippedStep[];
}

export class ExpenseWorkflowError extends Error {
  readonly code: "invalid-argument" | "failed-precondition" | "permission-denied";

  constructor(
    code: "invalid-argument" | "failed-precondition" | "permission-denied",
    message: string,
  ) {
    super(message);
    this.name = "ExpenseWorkflowError";
    this.code = code;
  }
}

/* ------------------------------------------------------------- settings */

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? Array.from(
        new Set(
          value
            .filter((entry): entry is string => typeof entry === "string")
            .map((entry) => entry.trim())
            .filter(Boolean),
        ),
      )
    : [];

/**
 * Reads the organisation's expense settings into a predictable shape.
 *
 * Tolerant on purpose: the document is edited by an admin screen and may be
 * absent entirely on an organisation that has never turned the module on. A
 * malformed chain becomes an empty chain, which `assertUsableChain` then
 * refuses with a message an admin can act on.
 */
export const parseExpenseSettings = (raw: unknown): ExpenseSettings => {
  const source = (raw ?? {}) as Record<string, unknown>;
  const rawChain = Array.isArray(source.approvalChain) ? source.approvalChain : [];

  const approvalChain = rawChain
    .map((entry, index) => {
      const step = (entry ?? {}) as Record<string, unknown>;
      const title = typeof step.title === "string" ? step.title.trim() : "";
      return {
        step: typeof step.step === "number" ? step.step : index + 1,
        title: title || `Approver ${index + 1}`,
        approverUids: asStringArray(step.approverUids),
      };
    })
    .sort((a, b) => a.step - b.step)
    // Renumber so the chain is always 1..n with no gaps, whatever was stored.
    .map((entry, index) => ({ ...entry, step: index + 1 }));

  return {
    enabled: source.enabled === true,
    approvalChain,
    treasurerUids: asStringArray(source.treasurerUids),
    selfApprovalPolicy: source.selfApprovalPolicy === "skip_step" ? "skip_step" : "block",
  };
};

export const assertUsableChain = (settings: ExpenseSettings) => {
  if (!settings.enabled) {
    throw new ExpenseWorkflowError(
      "failed-precondition",
      "Expenses are not switched on for your association yet.",
    );
  }
  if (settings.approvalChain.length === 0) {
    throw new ExpenseWorkflowError(
      "failed-precondition",
      "No approvers have been set up. Ask an admin to configure the approval chain.",
    );
  }
  const emptyStep = settings.approvalChain.find((step) => step.approverUids.length === 0);
  if (emptyStep) {
    throw new ExpenseWorkflowError(
      "failed-precondition",
      `No one is assigned to "${emptyStep.title}". Ask an admin to finish the approval chain.`,
    );
  }
  if (settings.treasurerUids.length === 0) {
    throw new ExpenseWorkflowError(
      "failed-precondition",
      "No treasurer has been set up. Ask an admin to assign one.",
    );
  }
};

export const stepAt = (settings: ExpenseSettings, step: number): ApprovalStep | null =>
  settings.approvalChain.find((entry) => entry.step === step) ?? null;

export const isTreasurer = (settings: ExpenseSettings, uid: string): boolean =>
  settings.treasurerUids.includes(uid);

/* ------------------------------------------------------------- evidence */

/**
 * The purchase happens outside the app, so the attachments are the only thing
 * anyone can judge the request on. At least one item is always required.
 *
 * A receipt on its own is fine and must not be nagged about: someone acting on
 * a phone call has nothing else to give. Evidence of the instruction on its
 * own is allowed too, because cash purchases from market traders often produce
 * no receipt and refusing them would make the module unusable - but it is the
 * weak case, so it has to be explained in writing and is surfaced to approvers.
 */
export const validateEvidence = (
  evidence: EvidenceInput[],
  noPurchaseEvidenceReason: string | null,
): { purchaseCount: number; instructionCount: number } => {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    throw new ExpenseWorkflowError(
      "invalid-argument",
      "Attach a receipt, or the message asking you to buy it, before submitting.",
    );
  }

  for (const item of evidence) {
    if (!EVIDENCE_KINDS.includes(item?.kind)) {
      throw new ExpenseWorkflowError("invalid-argument", "Unrecognised evidence type.");
    }
    if (typeof item.storagePath !== "string" || !item.storagePath.trim()) {
      throw new ExpenseWorkflowError("invalid-argument", "An attachment failed to upload. Try again.");
    }
  }

  const purchaseCount = evidence.filter((item) => item.kind === "purchase").length;
  const instructionCount = evidence.length - purchaseCount;

  if (purchaseCount === 0 && !(noPurchaseEvidenceReason ?? "").trim()) {
    throw new ExpenseWorkflowError(
      "invalid-argument",
      "There is no receipt attached. Tell the approvers why, so they can approve it with confidence.",
    );
  }

  return { purchaseCount, instructionCount };
};

/* ------------------------------------------------------------ placement */

/**
 * Who may actually decide at a step. The originator is always excluded: in a
 * small association the person who bought the chairs is often also the
 * Chairman, and nobody should approve their own reimbursement.
 */
export const eligibleApprovers = (step: ApprovalStep, originatorUid: string): string[] =>
  step.approverUids.filter((uid) => uid !== originatorUid);

export const canReviewStep = (
  settings: ExpenseSettings,
  step: number,
  uid: string,
  originatorUid: string,
): boolean => {
  const target = stepAt(settings, step);
  if (!target) {
    return false;
  }
  return eligibleApprovers(target, originatorUid).includes(uid);
};

/**
 * Where a request goes once it leaves `fromStep`. Walks forward over any steps
 * the originator is the sole approver of, applying `selfApprovalPolicy`, and
 * stops at the first step somebody else can decide. If every remaining step is
 * skippable the request is already fully approved and goes to the Treasurer.
 */
export const placeFrom = (
  settings: ExpenseSettings,
  fromStep: number,
  originatorUid: string,
): Placement => {
  const skipped: SkippedStep[] = [];

  for (const step of settings.approvalChain) {
    if (step.step < fromStep) {
      continue;
    }
    if (eligibleApprovers(step, originatorUid).length > 0) {
      return { status: "pending_approval", currentStep: step.step, skipped };
    }
    if (settings.selfApprovalPolicy === "block") {
      throw new ExpenseWorkflowError(
        "failed-precondition",
        `You are the only approver for "${step.title}", and nobody can approve their own expense. ` +
          "Ask an admin to add another approver.",
      );
    }
    skipped.push({
      step: step.step,
      title: step.title,
      reason: "Skipped: the requester is the only approver at this step.",
    });
  }

  return { status: "approved_awaiting_payment", currentStep: null, skipped };
};

/* ----------------------------------------------------------- transitions */

const ALLOWED_TRANSITIONS: Record<ExpenseStatus, ExpenseStatus[]> = {
  draft: ["pending_approval", "approved_awaiting_payment", "cancelled"],
  pending_approval: ["pending_approval", "approved_awaiting_payment", "rejected", "cancelled"],
  approved_awaiting_payment: ["paid", "on_hold", "cancelled"],
  on_hold: ["approved_awaiting_payment", "cancelled"],
  rejected: ["pending_approval", "approved_awaiting_payment", "cancelled"],
  paid: [],
  cancelled: [],
};

export const isTerminal = (status: ExpenseStatus): boolean =>
  ALLOWED_TRANSITIONS[status].length === 0;

export const assertTransition = (from: ExpenseStatus, to: ExpenseStatus) => {
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
    throw new ExpenseWorkflowError(
      "failed-precondition",
      `This request is ${describeStatus(from)} and cannot be ${describeStatus(to)}.`,
    );
  }
};

export const describeStatus = (status: ExpenseStatus): string => {
  switch (status) {
    case "draft":
      return "a draft";
    case "pending_approval":
      return "awaiting approval";
    case "approved_awaiting_payment":
      return "approved and awaiting payment";
    case "on_hold":
      return "on hold";
    case "paid":
      return "already paid";
    case "rejected":
      return "rejected";
    case "cancelled":
      return "cancelled";
  }
};

/*
 * On the amount, which must never be paid at a figure nobody approved:
 *
 * There is deliberately no guard for this, because the structure already
 * provides it. `amount` can only be written by `submitExpenseRequest`, which
 * accepts a request only in `draft` or `rejected` - and both of those place it
 * back at step 1, so the whole chain re-approves whatever the new figure is.
 * No path exists that changes the amount of a request already in flight.
 *
 * If an edit-while-pending callable is ever added, that invariant breaks and
 * this is the file that needs the guard.
 */

export const assertPaymentDetails = (input: {
  paidAt: Date;
  method: string;
  reference: string;
  now?: Date;
}) => {
  const now = input.now ?? new Date();
  if (Number.isNaN(input.paidAt.getTime())) {
    throw new ExpenseWorkflowError("invalid-argument", "Enter the date the payment was made.");
  }
  if (input.paidAt.getTime() > now.getTime()) {
    throw new ExpenseWorkflowError(
      "invalid-argument",
      "The payment date cannot be in the future.",
    );
  }
  if (!input.method.trim()) {
    throw new ExpenseWorkflowError("invalid-argument", "Enter how the payment was made.");
  }
  if (!input.reference.trim()) {
    throw new ExpenseWorkflowError(
      "invalid-argument",
      "Enter the payment reference, so the payment can be traced later.",
    );
  }
};
