/* eslint-env node */

const assert = require("node:assert/strict");
const test = require("node:test");

const { isApplicable, isSettlementInFlight } = require("../lib/payments");

// --- which statuses a gateway confirmation may still be applied from ---------

test("a pending intent can be applied", () => {
  assert.equal(isApplicable("pending"), true);
});

test("an expired intent can still be applied — the money really moved", () => {
  // A webhook that arrives after the 24h sweep is the exact case that
  // otherwise leaves a member charged with their balance untouched.
  assert.equal(isApplicable("expired"), true);
});

test("an already-succeeded intent is never re-applied", () => {
  // Providers retry delivery; this is what keeps a replay from double-crediting.
  assert.equal(isApplicable("succeeded"), false);
});

test("a processing intent is not applied — that status is the apply mutex", () => {
  // applyConfirmedGatewayContributionPayment sets "processing" while it works;
  // treating it as applicable would let a replay re-enter mid-apply.
  assert.equal(isApplicable("processing"), false);
});

test("a failed or refunded intent is not applied", () => {
  assert.equal(isApplicable("failed"), false);
  assert.equal(isApplicable("refunded"), false);
});

test("a missing or non-string status is not applied", () => {
  assert.equal(isApplicable(undefined), false);
  assert.equal(isApplicable(null), false);
  assert.equal(isApplicable(42), false);
});

// --- which pending intents the 24h sweep may retire -------------------------

test("an in-flight bank debit is protected from the sweep", () => {
  assert.equal(isSettlementInFlight({ settlementState: "in_flight" }), true);
});

test("an ordinary abandoned checkout is not protected", () => {
  assert.equal(isSettlementInFlight({}), false);
  assert.equal(isSettlementInFlight({ settlementState: null }), false);
});

test("an unknown settlementState does not protect the intent", () => {
  // Only the exact marker counts; a typo must not silently stop expiry.
  assert.equal(isSettlementInFlight({ settlementState: "inflight" }), false);
});

test("a missing document does not throw", () => {
  assert.equal(isSettlementInFlight(undefined), false);
  assert.equal(isSettlementInFlight(null), false);
});

// --- resolving the intent a dispute belongs to ------------------------------

const { disputePaymentIntentId } = require("../lib/payments");

test("a bare payment_intent id is used as-is", () => {
  assert.equal(disputePaymentIntentId({ payment_intent: "pi_123" }), "pi_123");
});

test("an expanded payment_intent object yields its id", () => {
  assert.equal(
    disputePaymentIntentId({ payment_intent: { id: "pi_456", object: "payment_intent" } }),
    "pi_456",
  );
});

test("a dispute with no payment_intent resolves to null, not a crash", () => {
  assert.equal(disputePaymentIntentId({}), null);
  assert.equal(disputePaymentIntentId(null), null);
  assert.equal(disputePaymentIntentId(undefined), null);
});

test("empty or malformed ids resolve to null", () => {
  assert.equal(disputePaymentIntentId({ payment_intent: "" }), null);
  assert.equal(disputePaymentIntentId({ payment_intent: { id: "" } }), null);
  assert.equal(disputePaymentIntentId({ payment_intent: 42 }), null);
});
