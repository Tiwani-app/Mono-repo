/* eslint-env node */

const assert = require("node:assert/strict");
const test = require("node:test");

const { removesContributor } = require("../lib/contributionsLedgerService");

test("reversing a member's only contribution removes them as a contributor", () => {
  assert.equal(removesContributor([{ id: "a" }], "a"), true);
});

test("a member with another live contribution stays a contributor", () => {
  assert.equal(removesContributor([{ id: "a" }, { id: "b" }], "a"), false);
});

test("already-reversed siblings do not keep the member counted", () => {
  // Otherwise a pool keeps counting contributors whose money was all returned.
  assert.equal(
    removesContributor([{ id: "a" }, { id: "b", reversedAt: new Date() }], "a"),
    true,
  );
});

test("a mix of reversed and live siblings keeps the member counted", () => {
  assert.equal(
    removesContributor(
      [{ id: "a" }, { id: "b", reversedAt: new Date() }, { id: "c" }],
      "a",
    ),
    false,
  );
});

test("an empty sibling set removes the contributor", () => {
  assert.equal(removesContributor([], "a"), true);
});

test("the entry being reversed is never counted as its own sibling", () => {
  // Guards the off-by-one that would leave contributorCount permanently high.
  assert.equal(removesContributor([{ id: "a" }, { id: "a" }], "a"), true);
});
