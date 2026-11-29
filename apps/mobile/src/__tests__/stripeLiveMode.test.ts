import { isStripeLiveKey } from "../utils/stripeKey";

// The matching build-time guard in app.config.js — which refuses a production
// build on a test key — is covered by tools/checks/verify-production-gate.sh.

describe("isStripeLiveKey", () => {
  it("recognises a live publishable key", () => {
    expect(isStripeLiveKey("pk_live_abc123")).toBe(true);
  });

  it("treats a test key as not live", () => {
    expect(isStripeLiveKey("pk_test_abc123")).toBe(false);
  });

  it("treats a missing key as not live", () => {
    expect(isStripeLiveKey("")).toBe(false);
  });
});
