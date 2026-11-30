import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";

const fs = require("fs");
const path = require("path");

const projectId = "tiwani-dev";
const firebaseWorkspace = process.env.TIWANI_FIREBASE_WORKSPACE
  ? path.resolve(process.env.TIWANI_FIREBASE_WORKSPACE)
  : path.resolve("../../backend/firebase");
let testEnv: RulesTestEnvironment;

const userRecord = (
  uid: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => ({
  uid,
  orgId: "org-1",
  fullName: uid,
  email: `${uid}@example.com`,
  phone: "555-0100",
  photoURL: null,
  role: "member",
  status: "active",
  financialStatus: "green",
  outstandingBalance: 0,
  address: "",
  maritalStatus: "single",
  dateOfBirth: "",
  spouseName: null,
  spouseDateOfBirth: null,
  weddingAnniversary: null,
  children: [],
  memberSince: "2026-01-01",
  joinedAt: new Date("2026-01-01T00:00:00.000Z"),
  notificationPreferences: {
    events: true,
    finance: true,
    voting: true,
    birthdays: true,
  },
  currencySymbol: "$",
  timezone: "Africa/Lagos",
  ...overrides,
});

const directoryRecord = (
  uid: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> => {
  const user = userRecord(uid, overrides);
  return {
    uid: user.uid,
    orgId: user.orgId,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    photoURL: user.photoURL,
    role: user.role,
    status: user.status,
    maritalStatus: user.maritalStatus,
    dateOfBirth: user.dateOfBirth,
    spouseName: user.spouseName,
    spouseDateOfBirth: user.spouseDateOfBirth,
    weddingAnniversary: user.weddingAnniversary,
    children: user.children,
    memberSince: user.memberSince,
  };
};

const seed = async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await db.doc("users/member-1").set(userRecord("member-1"));
    await db.doc("users/member-2").set(userRecord("member-2"));
    await db.doc("users/admin-1").set(
      userRecord("admin-1", {
        email: "admin@example.com",
        role: "admin",
      }),
    );
    await db.doc("users/other-org-member").set(
      userRecord("other-org-member", { orgId: "org-2" }),
    );
    await db.doc("users/suspended-1").set(
      userRecord("suspended-1", { status: "suspended" }),
    );
    await db.doc("member_directory/member-1").set(directoryRecord("member-1"));
    await db.doc("member_directory/member-2").set(directoryRecord("member-2"));
    await db.doc("member_directory/admin-1").set(
      directoryRecord("admin-1", {
        email: "admin@example.com",
        role: "admin",
      }),
    );
    await db.doc("member_directory/other-org-member").set(
      directoryRecord("other-org-member", { orgId: "org-2" }),
    );
    await db.doc("events/event-1").set({
      eventId: "event-1",
      orgId: "org-1",
      title: "Town Hall",
      description: "Monthly meeting",
      category: "meeting",
      startTime: new Date("2026-07-01T18:00:00.000Z"),
      location: "Main Hall",
      capacity: 50,
      createdBy: "admin-1",
      status: "published",
      rsvpList: [],
      attendeeList: [],
    });
    await db.doc("events/draft-event").set({
      eventId: "draft-event",
      orgId: "org-1",
      title: "Draft Event",
      description: "Admin planning draft",
      category: "meeting",
      startTime: new Date("2026-08-01T18:00:00.000Z"),
      location: "Main Hall",
      capacity: 50,
      createdBy: "admin-1",
      status: "draft",
      rsvpList: [],
      attendeeList: [],
    });
    await db.doc("finance/charge-1").set({
      entryId: "charge-1",
      orgId: "org-1",
      memberId: "member-1",
      type: "dues",
      label: "Q3 Dues",
      amount: 100,
      amountPaid: 0,
      dueDate: new Date("2026-08-01T00:00:00.000Z"),
      paidStatus: "unpaid",
      note: "",
      recordedBy: "admin-1",
    });
    await db.doc("fx_rates/USD_NGN").set({
      pair: "USD_NGN",
      midRate: 1500,
      source: "openexchangerates",
      crossCheckRate: 1505,
      crossCheckSource: "exchangeratesapi",
      cbnReferenceRate: null,
      fetchedAt: new Date("2026-06-01T00:00:00.000Z"),
      lastAttemptAt: new Date("2026-06-01T00:00:00.000Z"),
      lastError: null,
    });
    await db.doc("payment_intents/intent-1").set({
      intentId: "intent-1",
      orgId: "org-1",
      memberId: "member-1",
      provider: "stripe",
      providerReference: "pi_test_123",
      status: "pending",
      targetType: "charge",
      targetId: "charge-1",
      amount: 100,
      currency: "NGN",
      amountMinorUnits: 10000,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      confirmedAt: null,
      failureReason: null,
      appliedEntryId: null,
    });
    // Expenses: officer-1 is an approver but not an admin, so the officer
    // branch of the read rule is proved on its own rather than through isAdmin.
    await db.doc("users/officer-1").set(userRecord("officer-1"));
    await db.doc("organisations/org-1").set({
      orgId: "org-1",
      name: "Tiwani Test Org",
      expense: {
        enabled: true,
        approvalChain: [
          { step: 1, title: "Committee Chairman", approverUids: ["officer-1"] },
        ],
        treasurerUids: ["admin-1"],
        selfApprovalPolicy: "block",
        officerUids: ["officer-1", "admin-1"],
      },
    });
    await db.doc("expense_requests/expense-1").set({
      requestId: "expense-1",
      orgId: "org-1",
      memberId: "member-1",
      memberName: "Member One",
      title: "Chairs for the August meeting",
      category: "equipment",
      amount: 5000,
      status: "pending_approval",
      currentStep: 1,
      revision: 0,
      approvals: [],
      evidence: [
        {
          kind: "purchase",
          storagePath: "orgs/org-1/expenses/expense-1/receipt.jpg",
          fileName: "receipt.jpg",
          contentType: "image/jpeg",
        },
      ],
      hasPurchaseEvidence: true,
      noPurchaseEvidenceReason: null,
      createdAt: new Date("2026-08-01T00:00:00.000Z"),
    });
    await db.doc("join_requests/request-1").set({
      requestId: "request-1",
      orgId: "org-1",
      fullName: "Applicant",
      email: "applicant@example.com",
      phone: "555-0102",
      message: "Please approve me",
      status: "pending",
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      reviewedAt: null,
      reviewedBy: null,
    });
    await db.doc("audit_logs/log-1").set({
      action: "finance.payment_recorded",
      actorRole: "admin",
      actorUid: "admin-1",
      orgId: "org-1",
      targetPath: "finance/charge-1",
      details: { amount: 100 },
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
    });
    await db.doc("audit_logs/other-org-log").set({
      action: "finance.payment_recorded",
      actorRole: "admin",
      actorUid: "other-admin",
      orgId: "org-2",
      targetPath: "finance/other-charge",
      details: { amount: 100 },
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
    });
    await db.doc("announcements/old-announcement").set({
      notifId: "old-announcement",
      orgId: "org-1",
      title: "Before membership",
      body: "This should not be visible to future members.",
      type: "general",
      targetAudience: "all",
      readBy: [],
      sentAt: new Date("2025-12-31T23:59:00.000Z"),
    });
    await db.doc("announcements/current-announcement").set({
      notifId: "current-announcement",
      orgId: "org-1",
      title: "After membership",
      body: "This is visible to existing members.",
      type: "general",
      targetAudience: "all",
      readBy: [],
      sentAt: new Date("2026-01-01T00:01:00.000Z"),
    });
    await db.doc("polls/poll-1").set({
      pollId: "poll-1",
      orgId: "org-1",
      title: "Venue",
      question: "Where should we meet?",
      status: "open",
      resultVisibility: "after_vote",
      totalVotes: 0,
      options: [{ optionId: "hall", label: "Hall", voteCount: 0 }],
    });
    await db.doc("polls/draft-poll").set({
      pollId: "draft-poll",
      orgId: "org-1",
      title: "Draft Poll",
      question: "Should members see this?",
      status: "draft",
      resultVisibility: "after_vote",
      totalVotes: 0,
      options: [{ optionId: "yes", label: "Yes", voteCount: 0 }],
    });
    await db.doc("elections/election-1").set({
      electionId: "election-1",
      orgId: "org-1",
      title: "Executive Election",
      ballotType: "single_choice",
      status: "open",
      resultVisibility: "after_close",
      races: [],
    });
    await db.doc("elections/draft-election").set({
      electionId: "draft-election",
      orgId: "org-1",
      title: "Draft Election",
      ballotType: "single_choice",
      status: "draft",
      resultVisibility: "after_close",
      races: [],
    });
  });
};

// initializeTestEnvironment can take >10s on a cold emulator, well past
// Jest's 5s default hook timeout.
beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: fs.readFileSync(path.join(firebaseWorkspace, "firestore.rules"), "utf8"),
    },
  });
}, 60000);

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed();
});

afterAll(async () => {
  await testEnv?.cleanup();
});

describe("Firestore security rules", () => {
  it("blocks unauthenticated reads", async () => {
    const db = testEnv.unauthenticatedContext().firestore();

    await assertFails(db.doc("users/member-1").get());
  });

  it("allows active members to read same-org member directory but not private users", async () => {
    const db = testEnv.authenticatedContext("member-1").firestore();

    await assertSucceeds(db.doc("users/member-1").get());
    await assertFails(db.doc("users/member-2").get());
    await assertFails(db.doc("users/other-org-member").get());
    await assertSucceeds(db.doc("member_directory/member-2").get());
    await assertFails(db.doc("member_directory/other-org-member").get());
  });

  it("allows active members to list active same-org member directory records", async () => {
    const db = testEnv.authenticatedContext("member-1").firestore();

    await assertSucceeds(
      db
        .collection("member_directory")
        .where("orgId", "==", "org-1")
        .where("status", "==", "active")
        .get(),
    );
  });

  it("allows signed-in users to restore their own profile state", async () => {
    const suspendedDb = testEnv.authenticatedContext("suspended-1").firestore();
    const unprovisionedDb = testEnv.authenticatedContext("unprovisioned-1").firestore();

    await assertSucceeds(suspendedDb.doc("users/suspended-1").get());
    await assertFails(suspendedDb.doc("users/member-1").get());
    await assertSucceeds(unprovisionedDb.doc("users/unprovisioned-1").get());
  });

  it("allows members to update profile preferences but not role or finance status", async () => {
    const db = testEnv.authenticatedContext("member-1").firestore();

    await assertSucceeds(
      db.doc("users/member-1").update({
        notificationPreferences: { events: false, finance: true, voting: true },
      }),
    );
    await assertFails(db.doc("users/member-1").update({ role: "admin" }));
    await assertFails(db.doc("users/member-1").update({ outstandingBalance: 25 }));
  });

  it("allows members to RSVP but blocks cross-user finance writes", async () => {
    const memberDb = testEnv.authenticatedContext("member-1").firestore();

    await assertSucceeds(
      memberDb.doc("events/event-1").update({ rsvpList: ["member-1"] }),
    );
    await assertFails(
      memberDb.doc("finance/charge-1").update({ amountPaid: 100 }),
    );
  });

  it("allows only admins to create and delete attendance records", async () => {
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();
    const memberDb = testEnv.authenticatedContext("member-1").firestore();
    const attendancePath = "users/member-1/attendance/event-1";
    const attendanceRecord = {
      eventId: "event-1",
      method: "admin_tap",
      checkedInAt: new Date(),
    };

    await assertSucceeds(adminDb.doc(attendancePath).set(attendanceRecord));
    await assertFails(memberDb.doc(attendancePath).delete());
    await assertSucceeds(adminDb.doc(attendancePath).delete());
    await assertFails(memberDb.doc(attendancePath).set(attendanceRecord));
  });

  it("allows admins to read same-org audit logs only", async () => {
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();
    const memberDb = testEnv.authenticatedContext("member-1").firestore();

    await assertSucceeds(adminDb.doc("audit_logs/log-1").get());
    await assertFails(adminDb.doc("audit_logs/other-org-log").get());
    await assertFails(memberDb.doc("audit_logs/log-1").get());
    await assertFails(
      adminDb.doc("audit_logs/log-1").update({ action: "tampered" }),
    );
  });

  it("hides announcements sent before the member joined", async () => {
    const memberDb = testEnv.authenticatedContext("member-1").firestore();

    await assertFails(memberDb.doc("announcements/old-announcement").get());
    await assertSucceeds(
      memberDb.doc("announcements/current-announcement").get(),
    );
    await assertSucceeds(
      memberDb
        .collection("announcements")
        .where("orgId", "==", "org-1")
        .where("targetAudience", "==", "all")
        .where("sentAt", ">=", new Date("2026-01-01T00:00:00.000Z"))
        .orderBy("sentAt", "desc")
        .get(),
    );
    await assertFails(
      memberDb
        .collection("announcements")
        .where("orgId", "==", "org-1")
        .where("targetAudience", "==", "all")
        .orderBy("sentAt", "desc")
        .get(),
    );
  });

  it("allows the app's notification feed queries for members and admins", async () => {
    // Mirrors subscribeToNotifications: both feeds bound sentAt by the
    // member's joinedAt, which the rules require. joinedAt here has
    // milliseconds, as real profiles do.
    const joinedAt = new Date("2026-05-15T22:53:36.833Z");
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.doc("users/member-ms").set(userRecord("member-ms", { joinedAt }));
      await db
        .doc("users/admin-ms")
        .set(userRecord("admin-ms", { joinedAt, role: "admin" }));
    });
    const feed = (uid: string, audience: string, visibleAfter: Date) =>
      testEnv
        .authenticatedContext(uid)
        .firestore()
        .collection("announcements")
        .where("orgId", "==", "org-1")
        .where("sentAt", ">=", visibleAfter)
        .orderBy("sentAt", "desc")
        .limit(100)
        .where("targetAudience", "==", audience)
        .get();

    for (const uid of ["member-ms", "admin-ms"]) {
      await assertSucceeds(feed(uid, "all", joinedAt));
      await assertSucceeds(feed(uid, uid, joinedAt));
    }
    // One millisecond before joinedAt can include announcements the member
    // may not read, so the whole query is refused: the permission-denied
    // "Could not subscribe to notifications" error.
    await assertFails(
      feed("member-ms", "all", new Date(joinedAt.getTime() - 1)),
    );
  });

  it("requires member list queries to match published event visibility", async () => {
    const memberDb = testEnv.authenticatedContext("member-1").firestore();
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();

    await assertSucceeds(
      memberDb
        .collection("events")
        .where("orgId", "==", "org-1")
        .where("status", "==", "published")
        .get(),
    );
    await assertFails(
      memberDb.collection("events").where("orgId", "==", "org-1").get(),
    );
    await assertSucceeds(
      adminDb.collection("events").where("orgId", "==", "org-1").get(),
    );
  });

  it("requires member list queries to exclude draft polls and elections", async () => {
    const memberDb = testEnv.authenticatedContext("member-1").firestore();
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();

    await assertSucceeds(
      memberDb
        .collection("polls")
        .where("orgId", "==", "org-1")
        .where("status", "in", ["open", "closed"])
        .get(),
    );
    await assertSucceeds(
      memberDb
        .collection("elections")
        .where("orgId", "==", "org-1")
        .where("status", "in", ["open", "closed"])
        .get(),
    );
    await assertFails(
      memberDb.collection("polls").where("orgId", "==", "org-1").get(),
    );
    await assertFails(
      memberDb.collection("elections").where("orgId", "==", "org-1").get(),
    );
    await assertSucceeds(
      adminDb.collection("polls").where("orgId", "==", "org-1").get(),
    );
    await assertSucceeds(
      adminDb.collection("elections").where("orgId", "==", "org-1").get(),
    );
  });

  it("allows admins to decline join requests but not approve them client-side", async () => {
    const db = testEnv.authenticatedContext("admin-1").firestore();

    await assertSucceeds(
      db.doc("join_requests/request-1").update({
        status: "declined",
        reviewedAt: new Date("2026-06-02T00:00:00.000Z"),
        reviewedBy: "admin-1",
      }),
    );

    await testEnv.clearFirestore();
    await seed();

    await assertFails(
      db.doc("join_requests/request-1").update({
        status: "approved",
        reviewedAt: new Date("2026-06-02T00:00:00.000Z"),
        reviewedBy: "admin-1",
      }),
    );
  });

  it("allows members to request their own account deletion only", async () => {
    const memberDb = testEnv.authenticatedContext("member-1").firestore();
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();
    const otherMemberDb = testEnv.authenticatedContext("member-2").firestore();

    await assertSucceeds(
      memberDb.doc("account_deletion_requests/member-1").set({
        requestId: "member-1",
        orgId: "org-1",
        uid: "member-1",
        fullName: "Member One",
        email: "member-1@example.com",
        reason: "I no longer want to use the app.",
        status: "requested",
        requestedAt: new Date("2026-06-03T00:00:00.000Z"),
        reviewedAt: null,
        reviewedBy: null,
        completedAt: null,
      }),
    );

    await assertSucceeds(
      adminDb
        .collection("account_deletion_requests")
        .where("orgId", "==", "org-1")
        .get(),
    );
    await assertFails(
      otherMemberDb.doc("account_deletion_requests/member-1").get(),
    );
    await assertFails(
      memberDb.doc("account_deletion_requests/member-2").set({
        requestId: "member-2",
        orgId: "org-1",
        uid: "member-2",
        fullName: "Member Two",
        email: "member-2@example.com",
        reason: "Trying to delete someone else.",
        status: "requested",
        requestedAt: new Date("2026-06-03T00:00:00.000Z"),
        reviewedAt: null,
        reviewedBy: null,
        completedAt: null,
      }),
    );
  });

  it("scopes expense reads to the claimant, admins and expense officers, and blocks all client writes", async () => {
    const ownerDb = testEnv.authenticatedContext("member-1").firestore();
    const officerDb = testEnv.authenticatedContext("officer-1").firestore();
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();
    const otherMemberDb = testEnv.authenticatedContext("member-2").firestore();
    const otherOrgDb = testEnv.authenticatedContext("other-org-member").firestore();

    await assertSucceeds(ownerDb.doc("expense_requests/expense-1").get());
    await assertSucceeds(officerDb.doc("expense_requests/expense-1").get());
    await assertSucceeds(adminDb.doc("expense_requests/expense-1").get());

    // An ordinary member must not see someone else's claim, and nobody
    // outside the organisation may see it at all.
    await assertFails(otherMemberDb.doc("expense_requests/expense-1").get());
    await assertFails(otherOrgDb.doc("expense_requests/expense-1").get());

    // Every write goes through a callable. No client may file, approve or pay
    // by writing the document directly.
    await assertFails(
      ownerDb.doc("expense_requests/expense-2").set({
        requestId: "expense-2",
        orgId: "org-1",
        memberId: "member-1",
        amount: 5000,
        status: "pending_approval",
      }),
    );
    await assertFails(
      officerDb.doc("expense_requests/expense-1").update({ status: "approved_awaiting_payment" }),
    );
    await assertFails(
      adminDb.doc("expense_requests/expense-1").update({ status: "paid" }),
    );
    await assertFails(ownerDb.doc("expense_requests/expense-1").delete());
  });

  it("scopes payment_intents reads to the owning member or a same-org admin, and blocks all client writes", async () => {
    const ownerDb = testEnv.authenticatedContext("member-1").firestore();
    const otherMemberDb = testEnv.authenticatedContext("member-2").firestore();
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();

    await assertSucceeds(ownerDb.doc("payment_intents/intent-1").get());
    await assertFails(otherMemberDb.doc("payment_intents/intent-1").get());
    await assertSucceeds(adminDb.doc("payment_intents/intent-1").get());

    const newIntent = {
      intentId: "intent-2",
      orgId: "org-1",
      memberId: "member-1",
      provider: "stripe",
      providerReference: "pi_test_999",
      status: "pending",
      targetType: "charge",
      targetId: "charge-1",
      amount: 50,
      currency: "NGN",
      amountMinorUnits: 5000,
      createdAt: new Date(),
      confirmedAt: null,
      failureReason: null,
      appliedEntryId: null,
    };
    await assertFails(ownerDb.doc("payment_intents/intent-2").set(newIntent));
    await assertFails(adminDb.doc("payment_intents/intent-2").set(newIntent));
    await assertFails(ownerDb.doc("payment_intents/intent-1").update({ status: "succeeded" }));
    await assertFails(adminDb.doc("payment_intents/intent-1").update({ status: "succeeded" }));
    await assertFails(ownerDb.doc("payment_intents/intent-1").delete());
  });

  it("lets any signed-in member read fx_rates but blocks every client write", async () => {
    const memberDb = testEnv.authenticatedContext("member-1").firestore();
    const adminDb = testEnv.authenticatedContext("admin-1").firestore();
    const otherOrgDb = testEnv
      .authenticatedContext("other-org-member")
      .firestore();
    const unauthedDb = testEnv.unauthenticatedContext().firestore();

    // Shared across orgs, so a member of any org may read it; the app shows the rate.
    await assertSucceeds(memberDb.doc("fx_rates/USD_NGN").get());
    await assertSucceeds(adminDb.doc("fx_rates/USD_NGN").get());
    await assertSucceeds(otherOrgDb.doc("fx_rates/USD_NGN").get());
    await assertFails(unauthedDb.doc("fx_rates/USD_NGN").get());

    // Only the scheduled job (Admin SDK) writes rates — not even an admin may.
    const forgedRate = {
      pair: "USD_NGN",
      midRate: 99999,
      source: "forged",
      crossCheckRate: 99999,
      crossCheckSource: "forged",
      cbnReferenceRate: null,
      fetchedAt: new Date(),
      lastAttemptAt: new Date(),
      lastError: null,
    };
    await assertFails(memberDb.doc("fx_rates/USD_NGN").set(forgedRate));
    await assertFails(adminDb.doc("fx_rates/USD_NGN").set(forgedRate));
    await assertFails(adminDb.doc("fx_rates/USD_NGN").update({ midRate: 1 }));
    await assertFails(adminDb.doc("fx_rates/USD_NGN").delete());
  });

  it("blocks direct poll vote writes until secure voting functions exist", async () => {
    const db = testEnv.authenticatedContext("member-1").firestore();

    await assertFails(
      db.doc("polls/poll-1/votes/member-1").set({
        optionId: "hall",
        votedAt: new Date("2026-06-02T00:00:00.000Z"),
      }),
    );
  });
});
