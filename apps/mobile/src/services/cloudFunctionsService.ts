import { env } from "../config/env";
import {
  firebaseAuth,
  firebaseFunctions,
  requireFirebaseApp,
} from "../config/firebase";
import type { Role } from "../types/user";
import type {
  MemberInput,
} from "./membersService";
import type {
  BulkPaymentItem,
  ChargeInput,
  DuesPeriodInput,
  PaymentInput,
} from "./financeService";
import type {
  InitiatePaymentInput,
  InitiatePaymentResult,
  PaymentIntentStatus,
  PaystackRateInfo,
} from "./paymentsService";
import type {
  BulkContributionInput,
  ContributionPoolInput,
  RecordContributionInput,
  WithdrawRequestInput,
} from "./contributionsService";
import type {
  ElectionInput,
  ElectionVoterReceiptPayload,
  PollInput,
  RaceResult,
} from "./votingService";
import type {
  SendAnnouncementInput,
  SendAnnouncementResult,
} from "./notificationsService";

export interface SetupDeliveryResult {
  setupEmailError: string | null;
  setupEmailSent: boolean;
  setupLink: string | null;
}

export interface CallableResult<TResponse> {
  data: TResponse;
}

interface CallableHttpResponse<TResponse> {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
  result?: TResponse;
}

const isUnauthenticatedCallableError = (error: unknown) => {
  if (!(error instanceof Error)) {
    return false;
  }
  const maybeCode =
    "code" in error && typeof error.code === "string" ? error.code : "";
  const message = error.message.toLowerCase();
  return (
    maybeCode.includes("unauthenticated") ||
    message.includes("unauthenticated")
  );
};

const messageForCallableError = (status: string | undefined, message = "") => {
  if (status === "UNAUTHENTICATED") {
    return "Your session expired. Please sign in again.";
  }
  if (message) {
    return message;
  }
  return "The server could not complete this request.";
};

const messageForUnexpectedHttpResponse = (name: string, status: number) => {
  if (status === 401 || status === 403) {
    return `The server rejected the ${name} request before it reached Firebase Auth. Please try again after the latest backend deployment.`;
  }
  if (status === 404) {
    return `The server endpoint for ${name} was not found. Please redeploy Cloud Functions and try again.`;
  }
  return `The server returned an unexpected response while running ${name}.`;
};

const callCloudFunctionWithToken = async <TRequest, TResponse>(
  name: string,
  payload: TRequest,
  idToken: string,
): Promise<TResponse> => {
  const endpoint = `https://${env.firebaseFunctionsRegion}-${env.firebaseProjectId}.cloudfunctions.net/${name}`;
  const response = await fetch(endpoint, {
    body: JSON.stringify({ data: payload }),
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    method: "POST",
  });
  const responseText = await response.text();
  let body: CallableHttpResponse<TResponse> | null = null;
  try {
    body = responseText
      ? (JSON.parse(responseText) as CallableHttpResponse<TResponse>)
      : null;
  } catch {
    throw new Error(messageForUnexpectedHttpResponse(name, response.status));
  }
  if (!body) {
    throw new Error(messageForUnexpectedHttpResponse(name, response.status));
  }
  if (!response.ok || body.error) {
    throw new Error(
      messageForCallableError(body.error?.status, body.error?.message),
    );
  }
  if (!("result" in body)) {
    throw new Error("The server returned an empty response.");
  }
  return body.result as TResponse;
};

export const callCloudFunction = async <TRequest, TResponse>(
  name: string,
  payload: TRequest,
): Promise<TResponse> => {
  requireFirebaseApp();
  const currentUser = firebaseAuth().currentUser;
  const idToken = currentUser ? await currentUser.getIdToken(true) : null;
  try {
    const callable =
      firebaseFunctions().httpsCallable<TRequest, TResponse>(name);
    const result = (await callable(payload)) as CallableResult<TResponse>;
    return result.data;
  } catch (error) {
    if (isUnauthenticatedCallableError(error)) {
      if (idToken) {
        return callCloudFunctionWithToken<TRequest, TResponse>(
          name,
          payload,
          idToken,
        );
      }
      throw new Error("Your session expired. Please sign in again.");
    }
    throw error;
  }
};

export const requestAccountDeletionCallable = (reason: string) =>
  callCloudFunction<{ reason: string }, { ok: boolean; requestId: string }>(
    "requestAccountDeletion",
    { reason },
  );

export const completeAccountDeletionCallable = (requestId: string) =>
  callCloudFunction<
    { requestId: string },
    {
      authDeleted: boolean;
      ok: boolean;
      profileAnonymized: boolean;
      profileDeleted?: boolean;
      requestId: string;
      tokenCount: number;
    }
  >("completeAccountDeletion", { requestId });

export const declineAccountDeletionCallable = (requestId: string) =>
  callCloudFunction<{ requestId: string }, { ok: boolean; requestId: string }>(
    "declineAccountDeletion",
    { requestId },
  );

export const declineJoinRequestCallable = (requestId: string) =>
  callCloudFunction<{ requestId: string }, { ok: boolean; requestId: string }>(
    "declineJoinRequest",
    { requestId },
  );

export const approveJoinRequestCallable = (requestId: string) =>
  callCloudFunction<
    { requestId: string },
    { ok: boolean; requestId: string; uid: string } & SetupDeliveryResult
  >("approveJoinRequest", { requestId });

export const createMemberAccountCallable = (data: MemberInput) =>
  callCloudFunction<
    MemberInput,
    { ok: boolean; uid: string } & SetupDeliveryResult
  >("createMemberAccount", data);

export const suspendMemberCallable = (uid: string) =>
  callCloudFunction<{ uid: string }, { ok: boolean; status: "suspended"; uid: string }>(
    "suspendMember",
    { uid },
  );

export const reactivateMemberCallable = (uid: string) =>
  callCloudFunction<{ uid: string }, { ok: boolean; status: "active"; uid: string }>(
    "reactivateMember",
    { uid },
  );

export const updateMemberRoleCallable = (uid: string, role: Role) =>
  callCloudFunction<{ role: Role; uid: string }, { ok: boolean; role: Role; uid: string }>(
    "updateMemberRole",
    { role, uid },
  );

export const createFinancePeriodCallable = (data: DuesPeriodInput) =>
  callCloudFunction<
    {
      amount: number;
      dueDate: string;
      name: string;
      status: DuesPeriodInput["status"];
    },
    { chargedMembers: number; ok: boolean; periodId: string }
  >("createFinancePeriod", {
    amount: data.amount,
    dueDate: data.dueDate.toISOString(),
    name: data.name,
    status: data.status,
  });

export const createAdHocChargesCallable = (data: ChargeInput) =>
  callCloudFunction<
    {
      amount: number;
      dueDate: string | null;
      label: string;
      memberIds: string[];
      note: string;
      type: ChargeInput["type"];
    },
    { chargedMembers: number; ok: boolean }
  >("createAdHocCharges", {
    amount: data.amount,
    dueDate: data.dueDate ? data.dueDate.toISOString() : null,
    label: data.label,
    memberIds: data.memberIds,
    note: data.note,
    type: data.type,
  });

export const recordPaymentCallable = (data: PaymentInput) =>
  callCloudFunction<PaymentInput, { ok: boolean; paymentId: string }>(
    "recordPayment",
    data,
  );

export const recordBulkPaymentsCallable = (payments: BulkPaymentItem[]) =>
  callCloudFunction<
    { payments: BulkPaymentItem[] },
    {
      count: number;
      ok: boolean;
      results: { ok: boolean; paymentId: string; uid: string }[];
    }
  >("recordBulkPayments", { payments });

export const reversePaymentCallable = (paymentId: string, note: string) =>
  callCloudFunction<
    { note: string; paymentId: string },
    { ok: boolean; paymentId: string }
  >("reversePayment", { note, paymentId });

export const reverseContributionCallable = (
  entryId: string,
  note: string,
  refundedExternally: boolean,
) =>
  callCloudFunction<
    { entryId: string; note: string; refundedExternally: boolean },
    {
      ok: boolean;
      entryId: string;
      poolId: string;
      amount: number;
      contributorRemoved: boolean;
      refunded: boolean;
      refundedExternally: boolean;
    }
  >("reverseContribution", { entryId, note, refundedExternally });

export const deleteFinanceChargeCallable = (chargeEntryId: string) =>
  callCloudFunction<
    { chargeEntryId: string },
    { ok: boolean; chargeEntryId: string }
  >("deleteFinanceCharge", { chargeEntryId });

export const deleteFinancePeriodCallable = (periodId: string) =>
  callCloudFunction<
    { periodId: string },
    { ok: boolean; periodId: string; deletedCharges: number }
  >("deleteFinancePeriod", { periodId });

export const recalculateMemberFinanceStandingCallable = (uid: string) =>
  callCloudFunction<
    { uid: string },
    {
      financialStatus: "green" | "red";
      ok: boolean;
      outstandingBalance: number;
      uid: string;
    }
  >("recalculateMemberFinanceStanding", { uid });

export const initiatePaymentCallable = (data: InitiatePaymentInput) =>
  callCloudFunction<InitiatePaymentInput, InitiatePaymentResult>(
    "initiatePayment",
    data,
  );

export const getPaystackRateCallable = () =>
  callCloudFunction<Record<string, never>, PaystackRateInfo>(
    "getPaystackRate",
    {},
  );

export const checkPaymentStatusCallable = (intentId: string) =>
  callCloudFunction<{ intentId: string }, { status: PaymentIntentStatus }>(
    "checkPaymentStatus",
    { intentId },
  );

export const createContributionPoolCallable = (data: ContributionPoolInput) =>
  callCloudFunction<
    {
      endDate: string | null;
      expectedAmount: number;
      name: string;
      note: string;
    },
    { ok: boolean; poolId: string }
  >("createContributionPool", {
    endDate: data.endDate ? data.endDate.toISOString() : null,
    expectedAmount: data.expectedAmount,
    name: data.name,
    note: data.note,
  });

export const closeContributionPoolCallable = (poolId: string) =>
  callCloudFunction<{ poolId: string }, { ok: boolean; poolId: string }>(
    "closeContributionPool",
    { poolId },
  );

export const recordContributionCallable = (data: RecordContributionInput) =>
  callCloudFunction<
    RecordContributionInput,
    { entryId: string; ok: boolean; poolId: string }
  >("recordContribution", data);

export const recordBulkContributionsCallable = (data: BulkContributionInput) =>
  callCloudFunction<
    BulkContributionInput,
    {
      count: number;
      ok: boolean;
      results: { entryId: string; memberId: string; ok: boolean }[];
    }
  >("recordBulkContributions", data);

export const requestContributionWithdrawalCallable = (
  data: WithdrawRequestInput,
) =>
  callCloudFunction<WithdrawRequestInput, { ok: boolean; requestId: string }>(
    "requestContributionWithdrawal",
    data,
  );

export const reviewContributionWithdrawalCallable = (
  requestId: string,
  decision: "approve" | "reject",
  reviewNote: string,
) =>
  callCloudFunction<
    { decision: "approve" | "reject"; requestId: string; reviewNote: string },
    { ok: boolean; requestId: string; status: string }
  >("reviewContributionWithdrawal", { decision, requestId, reviewNote });

export const recordContributionPayoutCallable = (data: {
  note: string;
  paymentMethod: string;
  reference: string;
  requestId: string;
}) =>
  callCloudFunction<
    {
      note: string;
      paymentMethod: string;
      reference: string;
      requestId: string;
    },
    { ok: boolean; payoutEntryId: string; requestId: string }
  >("recordContributionPayout", data);

export const createPollCallable = (data: PollInput) =>
  callCloudFunction<
    Omit<PollInput, "expiresAt"> & { expiresAt: string | null },
    { ok: boolean; pollId: string }
  >(
    "createPoll",
    {
      ...data,
      expiresAt: data.expiresAt ? data.expiresAt.toISOString() : null,
    },
  );

export const updatePollCallable = (pollId: string, data: PollInput) =>
  callCloudFunction<
    Omit<PollInput, "expiresAt"> & { expiresAt: string | null; pollId: string },
    { ok: boolean; pollId: string }
  >("updatePoll", {
    ...data,
    expiresAt: data.expiresAt ? data.expiresAt.toISOString() : null,
    pollId,
  });

export const closePollCallable = (pollId: string) =>
  callCloudFunction<{ pollId: string }, { ok: boolean; pollId: string }>(
    "closePoll",
    { pollId },
  );

export const deletePollCallable = (pollId: string) =>
  callCloudFunction<{ pollId: string }, { ok: boolean; pollId: string }>(
    "deletePoll",
    { pollId },
  );

export const castPollVoteCallable = (pollId: string, optionId: string) =>
  callCloudFunction<
    { optionId: string; pollId: string },
    { ok: boolean; pollId: string }
  >("castPollVote", { optionId, pollId });

export const createElectionCallable = (data: ElectionInput) =>
  callCloudFunction<
    Omit<ElectionInput, "expiresAt"> & { expiresAt: string | null },
    { electionId: string; ok: boolean }
  >(
    "createElection",
    {
      ...data,
      expiresAt: data.expiresAt ? data.expiresAt.toISOString() : null,
    },
  );

export const updateElectionCallable = (
  electionId: string,
  data: ElectionInput,
) =>
  callCloudFunction<
    Omit<ElectionInput, "expiresAt"> & {
      electionId: string;
      expiresAt: string | null;
    },
    { electionId: string; ok: boolean }
  >("updateElection", {
    ...data,
    electionId,
    expiresAt: data.expiresAt ? data.expiresAt.toISOString() : null,
  });

export const closeElectionCallable = (electionId: string) =>
  callCloudFunction<
    { electionId: string },
    { electionId: string; ok: boolean }
  >("closeElection", { electionId });

export const deleteElectionCallable = (electionId: string) =>
  callCloudFunction<
    { electionId: string },
    { electionId: string; ok: boolean }
  >("deleteElection", { electionId });

export const castElectionBallotCallable = (
  electionId: string,
  choices: Record<string, string>,
) =>
  callCloudFunction<
    { choices: Record<string, string>; electionId: string },
    { ballotReceipt: string; electionId: string; ok: boolean }
  >("castElectionBallot", { choices, electionId });

export const generateElectionResultsCallable = (electionId: string) =>
  callCloudFunction<
    { electionId: string },
    { electionId: string; ok: boolean; races: RaceResult[] }
  >("generateElectionResults", { electionId });

export const listElectionVoterReceiptsCallable = (electionId: string) =>
  callCloudFunction<
    { electionId: string },
    {
      electionId: string;
      ok: boolean;
      receipts: ElectionVoterReceiptPayload[];
    }
  >("listElectionVoterReceipts", { electionId });

export const registerDeviceTokenCallable = (token: string, platform: string) =>
  callCloudFunction<
    { platform: string; token: string },
    { ok: boolean }
  >("registerDeviceToken", { platform, token });

export const sendAnnouncementPushCallable = (input: SendAnnouncementInput) =>
  callCloudFunction<
    SendAnnouncementInput,
    SendAnnouncementResult & {
      failed: number;
      invalidated: number;
    }
  >("sendAnnouncementPush", input);

/* ------------------------------------------------------------- expenses */

export interface ExpenseEvidencePayload {
  kind: "purchase" | "instruction";
  storagePath: string;
  fileName: string;
  contentType: string;
}

export interface SubmitExpensePayload {
  requestId?: string;
  title: string;
  category: string;
  amount: number;
  spentAt: string;
  description: string;
  evidence: ExpenseEvidencePayload[];
  noPurchaseEvidenceReason: string;
}

export const submitExpenseRequestCallable = (payload: SubmitExpensePayload) =>
  callCloudFunction<
    SubmitExpensePayload,
    { ok: boolean; requestId: string; status: string }
  >("submitExpenseRequest", payload);

export const reviewExpenseRequestCallable = (
  requestId: string,
  decision: "approve" | "reject",
  reason: string,
) =>
  callCloudFunction<
    { requestId: string; decision: string; reason: string },
    { ok: boolean; requestId: string; status: string }
  >("reviewExpenseRequest", { requestId, decision, reason });

export const holdExpenseRequestCallable = (requestId: string, reason: string) =>
  callCloudFunction<
    { requestId: string; reason: string },
    { ok: boolean; requestId: string; status: string }
  >("holdExpenseRequest", { requestId, reason });

export const releaseExpenseRequestCallable = (requestId: string) =>
  callCloudFunction<
    { requestId: string },
    { ok: boolean; requestId: string; status: string }
  >("releaseExpenseRequest", { requestId });

export const markExpenseRequestPaidCallable = (payload: {
  requestId: string;
  paidAt: string;
  method: string;
  reference: string;
  note: string;
}) =>
  callCloudFunction<
    typeof payload,
    { ok: boolean; requestId: string; status: string }
  >("markExpenseRequestPaid", payload);

export const cancelExpenseRequestCallable = (requestId: string) =>
  callCloudFunction<
    { requestId: string },
    { ok: boolean; requestId: string; status: string }
  >("cancelExpenseRequest", { requestId });

export const updateExpenseSettingsCallable = (payload: {
  enabled: boolean;
  approvalChain: { title: string; approverUids: string[] }[];
  treasurerUids: string[];
  selfApprovalPolicy: "block" | "skip_step";
}) => callCloudFunction<typeof payload, { ok: boolean }>("updateExpenseSettings", payload);
