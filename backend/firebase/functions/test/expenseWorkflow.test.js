/* eslint-env node */

const assert = require("node:assert/strict");
const test = require("node:test");

const {
  ExpenseWorkflowError,
  assertPaymentDetails,
  assertTransition,
  assertUsableChain,
  canReviewStep,
  eligibleApprovers,
  isTerminal,
  parseExpenseSettings,
  placeFrom,
  validateEvidence,
} = require("../lib/expenseWorkflow");

const ORIGINATOR = "uid-originator";
const CHAIRMAN = "uid-chairman";
const PRESIDENT = "uid-president";
const TREASURER = "uid-treasurer";

const settings = (overrides = {}) =>
  parseExpenseSettings({
    enabled: true,
    approvalChain: [
      { step: 1, title: "Committee Chairman", approverUids: [CHAIRMAN] },
      { step: 2, title: "President", approverUids: [PRESIDENT] },
    ],
    treasurerUids: [TREASURER],
    selfApprovalPolicy: "block",
    ...overrides,
  });

const purchase = { kind: "purchase", storagePath: "orgs/o/e/1.jpg", fileName: "1.jpg", contentType: "image/jpeg" };
const instruction = { kind: "instruction", storagePath: "orgs/o/e/2.png", fileName: "2.png", contentType: "image/png" };

const throwsWorkflow = (fn, match) =>
  assert.throws(fn, (error) => {
    assert.ok(error instanceof ExpenseWorkflowError, `expected ExpenseWorkflowError, got ${error.name}`);
    if (match) {
      assert.match(error.message, match);
    }
    return true;
  });

/* ----------------------------------------------------------- settings */

test("settings default to the safe end when the document is empty", () => {
  const parsed = parseExpenseSettings(undefined);
  assert.equal(parsed.enabled, false);
  assert.deepEqual(parsed.approvalChain, []);
  assert.equal(parsed.selfApprovalPolicy, "block");
});

test("a chain stored out of order is renumbered 1..n", () => {
  const parsed = parseExpenseSettings({
    enabled: true,
    approvalChain: [
      { step: 7, title: "President", approverUids: ["b"] },
      { step: 2, title: "Chairman", approverUids: ["a"] },
    ],
  });
  assert.deepEqual(
    parsed.approvalChain.map((entry) => [entry.step, entry.title]),
    [
      [1, "Chairman"],
      [2, "President"],
    ],
  );
});

test("duplicate approver uids are collapsed", () => {
  const parsed = parseExpenseSettings({
    approvalChain: [{ step: 1, title: "X", approverUids: ["a", "a", " a ", "b"] }],
  });
  assert.deepEqual(parsed.approvalChain[0].approverUids, ["a", "b"]);
});

test("an unusable chain is refused with a message an admin can act on", () => {
  throwsWorkflow(() => assertUsableChain(settings({ enabled: false })), /not switched on/);
  throwsWorkflow(() => assertUsableChain(settings({ approvalChain: [] })), /No approvers/);
  throwsWorkflow(
    () => assertUsableChain(settings({ approvalChain: [{ step: 1, title: "Chairman", approverUids: [] }] })),
    /No one is assigned to "Chairman"/,
  );
  throwsWorkflow(() => assertUsableChain(settings({ treasurerUids: [] })), /No treasurer/);
});

/* ----------------------------------------------------------- evidence */

test("a request with no evidence cannot be submitted", () => {
  throwsWorkflow(() => validateEvidence([], null), /Attach a receipt/);
});

test("a receipt on its own is accepted without a reason", () => {
  const counts = validateEvidence([purchase], null);
  assert.deepEqual(counts, { purchaseCount: 1, instructionCount: 0 });
});

test("instruction evidence alone is refused without a written reason", () => {
  throwsWorkflow(() => validateEvidence([instruction], null), /no receipt attached/i);
  throwsWorkflow(() => validateEvidence([instruction], "   "), /no receipt attached/i);
});

test("instruction evidence alone is accepted once the reason is given", () => {
  const counts = validateEvidence([instruction], "Paid cash at the market, no receipt given.");
  assert.deepEqual(counts, { purchaseCount: 0, instructionCount: 1 });
});

test("both kinds together need no reason", () => {
  const counts = validateEvidence([purchase, instruction], null);
  assert.deepEqual(counts, { purchaseCount: 1, instructionCount: 1 });
});

test("an unrecognised evidence kind or a missing upload path is refused", () => {
  throwsWorkflow(() => validateEvidence([{ ...purchase, kind: "selfie" }], null));
  throwsWorkflow(() => validateEvidence([{ ...purchase, storagePath: "" }], null), /failed to upload/);
});

/* ---------------------------------------------------------- placement */

test("a two-step chain starts at step 1", () => {
  const placement = placeFrom(settings(), 1, ORIGINATOR);
  assert.equal(placement.status, "pending_approval");
  assert.equal(placement.currentStep, 1);
  assert.deepEqual(placement.skipped, []);
});

test("approving step 1 moves it to step 2", () => {
  const placement = placeFrom(settings(), 2, ORIGINATOR);
  assert.equal(placement.status, "pending_approval");
  assert.equal(placement.currentStep, 2);
});

test("approving the last step sends it to the treasurer", () => {
  const placement = placeFrom(settings(), 3, ORIGINATOR);
  assert.equal(placement.status, "approved_awaiting_payment");
  assert.equal(placement.currentStep, null);
});

test("a one-step chain goes straight to the treasurer after one approval", () => {
  const single = settings({
    approvalChain: [{ step: 1, title: "President", approverUids: [PRESIDENT] }],
  });
  assert.equal(placeFrom(single, 1, ORIGINATOR).currentStep, 1);
  assert.equal(placeFrom(single, 2, ORIGINATOR).status, "approved_awaiting_payment");
});

test("a three-step chain walks every step in turn", () => {
  const three = settings({
    approvalChain: [
      { step: 1, title: "Chairman", approverUids: [CHAIRMAN] },
      { step: 2, title: "Vice President", approverUids: ["uid-vp"] },
      { step: 3, title: "President", approverUids: [PRESIDENT] },
    ],
  });
  assert.equal(placeFrom(three, 1, ORIGINATOR).currentStep, 1);
  assert.equal(placeFrom(three, 2, ORIGINATOR).currentStep, 2);
  assert.equal(placeFrom(three, 3, ORIGINATOR).currentStep, 3);
  assert.equal(placeFrom(three, 4, ORIGINATOR).status, "approved_awaiting_payment");
});

/* ------------------------------------------------------ self-approval */

test("nobody can approve their own expense, even when they hold the office", () => {
  const chain = settings();
  assert.deepEqual(eligibleApprovers(chain.approvalChain[0], CHAIRMAN), []);
  assert.equal(canReviewStep(chain, 1, CHAIRMAN, CHAIRMAN), false);
  assert.equal(canReviewStep(chain, 1, CHAIRMAN, ORIGINATOR), true);
});

test("a co-approver can still decide a step the originator sits on", () => {
  const shared = settings({
    approvalChain: [{ step: 1, title: "Committee", approverUids: [CHAIRMAN, PRESIDENT] }],
  });
  assert.equal(canReviewStep(shared, 1, PRESIDENT, CHAIRMAN), true);
  const placement = placeFrom(shared, 1, CHAIRMAN);
  assert.equal(placement.currentStep, 1);
  assert.deepEqual(placement.skipped, []);
});

test("block policy stops a request the originator is the only approver for", () => {
  throwsWorkflow(
    () => placeFrom(settings(), 1, CHAIRMAN),
    /only approver for "Committee Chairman"/,
  );
});

test("skip_step policy walks past that step and records why", () => {
  const skipping = settings({ selfApprovalPolicy: "skip_step" });
  const placement = placeFrom(skipping, 1, CHAIRMAN);
  assert.equal(placement.status, "pending_approval");
  assert.equal(placement.currentStep, 2);
  assert.equal(placement.skipped.length, 1);
  assert.equal(placement.skipped[0].step, 1);
  assert.match(placement.skipped[0].reason, /only approver/);
});

test("skip_step with the originator on every step approves it outright, with a trail", () => {
  const skipping = settings({
    selfApprovalPolicy: "skip_step",
    approvalChain: [
      { step: 1, title: "Chairman", approverUids: [ORIGINATOR] },
      { step: 2, title: "President", approverUids: [ORIGINATOR] },
    ],
  });
  const placement = placeFrom(skipping, 1, ORIGINATOR);
  assert.equal(placement.status, "approved_awaiting_payment");
  assert.equal(placement.skipped.length, 2);
});

/* --------------------------------------------------------- transitions */

test("paid and cancelled are terminal", () => {
  assert.equal(isTerminal("paid"), true);
  assert.equal(isTerminal("cancelled"), true);
  assert.equal(isTerminal("pending_approval"), false);
});

test("the legal moves are allowed", () => {
  const legal = [
    ["draft", "pending_approval"],
    ["pending_approval", "pending_approval"],
    ["pending_approval", "approved_awaiting_payment"],
    ["pending_approval", "rejected"],
    ["rejected", "pending_approval"],
    ["approved_awaiting_payment", "on_hold"],
    ["on_hold", "approved_awaiting_payment"],
    ["approved_awaiting_payment", "paid"],
    ["pending_approval", "cancelled"],
  ];
  for (const [from, to] of legal) {
    assert.doesNotThrow(() => assertTransition(from, to), `${from} -> ${to} should be allowed`);
  }
});

test("the illegal moves are refused", () => {
  const illegal = [
    ["paid", "cancelled"],
    ["paid", "approved_awaiting_payment"],
    ["cancelled", "pending_approval"],
    ["pending_approval", "paid"],
    ["on_hold", "paid"],
    ["draft", "paid"],
    ["rejected", "paid"],
  ];
  for (const [from, to] of illegal) {
    throwsWorkflow(() => assertTransition(from, to));
  }
});

test("an on-hold request cannot be paid until it is released", () => {
  throwsWorkflow(() => assertTransition("on_hold", "paid"), /on hold/);
});

/* ------------------------------------------------------------ payment */

test("payment needs a date, a method and a reference", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const paidAt = new Date("2026-11-29T12:00:00Z");
  assert.doesNotThrow(() =>
    assertPaymentDetails({ paidAt, method: "Bank transfer", reference: "FT2291", now }),
  );
  throwsWorkflow(
    () => assertPaymentDetails({ paidAt, method: "", reference: "FT2291", now }),
    /how the payment was made/,
  );
  throwsWorkflow(
    () => assertPaymentDetails({ paidAt, method: "Cash", reference: "  ", now }),
    /payment reference/,
  );
});

test("a payment cannot be dated in the future", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  throwsWorkflow(
    () =>
      assertPaymentDetails({
        paidAt: new Date("2026-12-02T12:00:00Z"),
        method: "Cash",
        reference: "x",
        now,
      }),
    /cannot be in the future/,
  );
});
