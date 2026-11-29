import {
  REFUND_ARRIVAL_BUSINESS_DAYS,
  getRefundArrivalDate,
  getRefundArrivalLabel,
  getRefundChannel,
  refundArrivalSentence,
  refundTimingSentence,
} from "../utils/refundArrival";

// A Wednesday, so ten business days has to cross two weekends.
const WEDNESDAY = new Date(2026, 10, 25, 12, 0, 0);

describe("getRefundChannel", () => {
  it("is stripe only once a refund was actually raised", () => {
    expect(getRefundChannel({ provider: "stripe", refundId: "re_1" })).toBe(
      "stripe",
    );
  });

  it("falls back to manual for a stripe entry with no refund id", () => {
    // Nothing was refunded, so there is no arrival to promise.
    expect(getRefundChannel({ provider: "stripe" })).toBe("manual");
  });

  it("treats paystack as paystack, refunded by hand in the dashboard", () => {
    expect(getRefundChannel({ provider: "paystack" })).toBe("paystack");
  });

  it("treats a cash entry as manual", () => {
    expect(getRefundChannel({})).toBe("manual");
  });
});

describe("getRefundArrivalDate", () => {
  it("skips weekends", () => {
    const arrival = getRefundArrivalDate(WEDNESDAY);
    expect(arrival.getMonth()).toBe(11);
    expect(arrival.getDate()).toBe(9);
  });

  it("counts the documented ten business days", () => {
    expect(REFUND_ARRIVAL_BUSINESS_DAYS).toBe(10);
  });
});

describe("getRefundArrivalLabel", () => {
  it("says nothing when the entry was never reversed", () => {
    expect(getRefundArrivalLabel(null, "stripe")).toBeNull();
  });

  it("quotes a card and a date for a gateway refund", () => {
    expect(getRefundArrivalLabel(WEDNESDAY, "stripe")).toBe(
      "Refunded to card · expect it by Dec 09, 2026",
    );
  });

  it("promises no date for a manual reversal", () => {
    expect(getRefundArrivalLabel(WEDNESDAY, "manual")).toBe(
      "Reversed · refund handled outside the app",
    );
  });
});

describe("reversal copy", () => {
  it("warns that Stripe keeps the processing fee", () => {
    expect(refundTimingSentence("stripe")).toMatch(/processing fee/);
  });

  it("tells a Paystack admin to refund in the dashboard first", () => {
    expect(refundTimingSentence("paystack")).toMatch(/Paystack dashboard/);
  });

  it("is explicit that cash sends nothing automatically", () => {
    expect(refundTimingSentence("manual")).toMatch(/No refund is sent/);
    expect(refundArrivalSentence("manual", WEDNESDAY)).toMatch(
      /Nothing was refunded automatically/,
    );
  });

  it("gives the member a date once the refund is away", () => {
    expect(refundArrivalSentence("stripe", WEDNESDAY)).toBe(
      "The money should reach their card by Dec 09, 2026.",
    );
  });
});
