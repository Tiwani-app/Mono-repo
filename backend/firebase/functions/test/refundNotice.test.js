/* eslint-env node */

const assert = require("node:assert/strict");
const test = require("node:test");

const {
  REFUND_ARRIVAL_BUSINESS_DAYS,
  addBusinessDays,
  refundNoticeBody,
} = require("../lib/refundNotice");

// A Wednesday, so a ten-business-day count has to cross two weekends.
const WEDNESDAY = new Date("2026-11-25T12:00:00Z");

test("business days skip weekends", () => {
  // Fri 27 Nov + 1 business day is Mon 30 Nov, not Sat 28 Nov.
  const friday = new Date("2026-11-27T12:00:00Z");
  assert.equal(addBusinessDays(friday, 1).getDate(), 30);
});

test("ten business days from a Wednesday lands two weeks later", () => {
  const arrival = addBusinessDays(WEDNESDAY, REFUND_ARRIVAL_BUSINESS_DAYS);
  assert.equal(arrival.getMonth(), 11); // December
  assert.equal(arrival.getDate(), 9);
});

test("a zero-day count does not move the date", () => {
  assert.equal(addBusinessDays(WEDNESDAY, 0).getTime(), WEDNESDAY.getTime());
});

test("a Stripe refund promises the card and a date", () => {
  const body = refundNoticeBody({
    amount: "$1",
    channel: "stripe",
    label: "New Hospital",
    refundedAt: WEDNESDAY,
  });
  assert.match(body, /^\$1 for New Hospital has been refunded to your card\./);
  assert.match(body, /It should reach you by Dec 09, 2026\.$/);
});

test("a Paystack refund names the Paystack account", () => {
  const body = refundNoticeBody({
    amount: "$1",
    channel: "paystack",
    label: "Ajo",
    refundedAt: WEDNESDAY,
  });
  assert.match(body, /your Paystack account/);
});

test("a cash reversal promises nothing, because nothing was sent", () => {
  // Inventing an arrival date for money no gateway is moving would have the
  // member waiting on a credit that is never coming.
  assert.equal(
    refundNoticeBody({
      amount: "$1",
      channel: "manual",
      label: "Ajo",
      refundedAt: WEDNESDAY,
    }),
    null,
  );
});
