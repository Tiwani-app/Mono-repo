import {
  getContributionTotals,
  isLiveContributionEntry,
  isReversibleContribution,
} from "../utils/contributionTotals";
import { ContributionEntry } from "../types/contributions";

const entry = (
  overrides: Partial<ContributionEntry> & Pick<ContributionEntry, "id">,
): ContributionEntry => ({
  amount: 100,
  createdAt: new Date("2026-11-01T00:00:00Z"),
  label: "Ajo",
  note: "",
  paidAt: new Date("2026-11-01T00:00:00Z"),
  poolId: "pool-1",
  type: "contribution",
  uid: "member-1",
  ...overrides,
});

describe("isReversibleContribution", () => {
  it("allows a live gateway contribution", () => {
    expect(
      isReversibleContribution(
        entry({ id: "a", provider: "stripe" }),
      ),
    ).toBe(true);
  });

  it("allows a contribution with no gateway behind it", () => {
    expect(isReversibleContribution(entry({ id: "a" }))).toBe(true);
  });

  it("refuses a payout", () => {
    expect(isReversibleContribution(entry({ id: "a", type: "payout" }))).toBe(
      false,
    );
  });

  it("refuses an already reversed contribution", () => {
    expect(
      isReversibleContribution(
        entry({ id: "a", reversedAt: new Date("2026-11-20T00:00:00Z") }),
      ),
    ).toBe(false);
  });
});

describe("isLiveContributionEntry", () => {
  it("keeps entries that were never reversed", () => {
    expect(isLiveContributionEntry(entry({ id: "a" }))).toBe(true);
    expect(isLiveContributionEntry(entry({ id: "b", reversedAt: null }))).toBe(
      true,
    );
  });

  it("drops a reversed entry", () => {
    expect(
      isLiveContributionEntry(
        entry({ id: "a", reversedAt: new Date("2026-11-20T00:00:00Z") }),
      ),
    ).toBe(false);
  });
});

describe("getContributionTotals", () => {
  it("excludes reversed contributions, matching the pool document", () => {
    const totals = getContributionTotals([
      entry({ id: "a", amount: 400 }),
      entry({
        id: "b",
        amount: 250,
        reversedAt: new Date("2026-11-20T00:00:00Z"),
      }),
      entry({ id: "c", amount: 100, type: "payout" }),
    ]);

    expect(totals.totalContributed).toBe(400);
    expect(totals.totalWithdrawn).toBe(100);
    expect(totals.available).toBe(300);
  });

  it("excludes a reversed payout too", () => {
    const totals = getContributionTotals([
      entry({ id: "a", amount: 400 }),
      entry({
        id: "b",
        amount: 100,
        type: "payout",
        reversedAt: new Date("2026-11-20T00:00:00Z"),
      }),
    ]);

    expect(totals.totalWithdrawn).toBe(0);
    expect(totals.available).toBe(400);
  });

  it("never reports a negative balance", () => {
    const totals = getContributionTotals([
      entry({ id: "a", amount: 50 }),
      entry({ id: "b", amount: 200, type: "payout" }),
    ]);

    expect(totals.available).toBe(0);
  });
});
