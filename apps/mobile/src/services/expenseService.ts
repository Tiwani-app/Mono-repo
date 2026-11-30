import { firebaseStorage } from '../config/firebase';
import { DataSyncSnapshotMeta } from '../types/sync';
import {
  ExpenseEvidence,
  ExpenseRequest,
  ExpenseSettings,
} from '../types/expense';
import {
  ExpenseEvidencePayload,
  cancelExpenseRequestCallable,
  holdExpenseRequestCallable,
  markExpenseRequestPaidCallable,
  releaseExpenseRequestCallable,
  reviewExpenseRequestCallable,
  submitExpenseRequestCallable,
  updateExpenseSettingsCallable,
} from './cloudFunctionsService';
import {
  expenseRequestFromRecord,
  expenseSettingsFromRecord,
} from './converters/expenseConverter';
import {
  currentUid,
  firestore,
  getCurrentOrgId,
  startOrgSubscription,
} from './firebaseHelpers';
import { sanitizeStorageFileName } from '../utils/sanitizeStorageFileName';

const MAX_EVIDENCE_BYTES = 15 * 1024 * 1024;

export interface EvidenceUpload {
  kind: ExpenseEvidence['kind'];
  uri: string;
  name: string;
  size: number | null;
  contentType: string;
}

/**
 * `memberId` narrows the query to one person's claims, and is required for
 * anyone who is not an admin or an expense officer.
 *
 * The read rule allows a document whose `memberId` is the caller, OR any
 * document if the caller is an admin or an officer. Firestore has to prove a
 * list query can never return a document the rule would refuse, and it cannot
 * do that from a document-dependent clause alone - so an unfiltered query by
 * an ordinary member is rejected outright with permission-denied. Filtering by
 * `memberId` is what makes the query provable.
 */
export const subscribeToExpenses = (
  callback: (expenses: ExpenseRequest[]) => void,
  memberId: string | null,
  onError?: (error: Error) => void,
  onSnapshotMeta?: (meta: DataSyncSnapshotMeta) => void,
) =>
  startOrgSubscription(
    'expense_requests',
    expenseRequestFromRecord,
    callback,
    (query) => {
      const scoped = memberId ? query.where('memberId', '==', memberId) : query;
      return scoped.orderBy('createdAt', 'desc').limit(200);
    },
    onError,
    onSnapshotMeta,
  );

/**
 * The approval chain lives on the organisation document, which every member
 * can already read, so this is a plain document listener rather than a
 * callable.
 */
export const subscribeToExpenseSettings = (
  callback: (settings: ExpenseSettings | null) => void,
  onError?: (error: Error) => void,
) => {
  let active = true;
  let unsubscribe = () => {};

  getCurrentOrgId()
    .then((orgId) => {
      if (!active) {
        return;
      }
      unsubscribe = firestore()
        .collection('organisations')
        .doc(orgId)
        .onSnapshot(
          (snapshot) => {
            if (!active) {
              return;
            }
            callback(
              snapshot.exists()
                ? expenseSettingsFromRecord({ ...(snapshot.data() ?? {}) })
                : null,
            );
          },
          (error) => {
            if (active) {
              onError?.(error as Error);
            }
          },
        );
    })
    .catch((error) => {
      if (active) {
        onError?.(error as Error);
      }
    });

  return () => {
    active = false;
    unsubscribe();
  };
};

/**
 * Uploads one piece of evidence and returns what the callable needs.
 *
 * Only the Storage path is kept. A download URL expires and cannot be
 * revoked, so it is resolved on demand instead of stored.
 */
export const uploadExpenseEvidence = async (
  requestDraftId: string,
  file: EvidenceUpload,
): Promise<ExpenseEvidencePayload> => {
  if (file.size !== null && file.size > MAX_EVIDENCE_BYTES) {
    throw new Error('Each attachment must be 15MB or smaller.');
  }
  const orgId = await getCurrentOrgId();
  // The uploader's uid is in the path so Storage rules can scope reads to the
  // claimant and the expense officers. A draft id alone carries no identity,
  // which would leave the rule unable to say whose receipt this is.
  const uid = currentUid();
  const storagePath = `organisations/${orgId}/expenses/${uid}/${requestDraftId}/${Date.now()}-${sanitizeStorageFileName(
    file.name,
  )}`;
  await firebaseStorage()
    .ref(storagePath)
    .putFile(file.uri, { contentType: file.contentType });

  return {
    kind: file.kind,
    storagePath,
    fileName: file.name.trim() || 'attachment',
    contentType: file.contentType,
  };
};

export const getEvidenceDownloadUrl = (storagePath: string): Promise<string> =>
  firebaseStorage().ref(storagePath).getDownloadURL();

export interface SubmitExpenseInput {
  requestId?: string;
  title: string;
  category: string;
  amount: number;
  spentAt: Date;
  description: string;
  evidence: ExpenseEvidencePayload[];
  noPurchaseEvidenceReason: string;
}

export const submitExpense = async (input: SubmitExpenseInput) => {
  const result = await submitExpenseRequestCallable({
    ...input,
    spentAt: input.spentAt.toISOString(),
  });
  return result;
};

export const approveExpense = (requestId: string) =>
  reviewExpenseRequestCallable(requestId, 'approve', '');

export const rejectExpense = (requestId: string, reason: string) =>
  reviewExpenseRequestCallable(requestId, 'reject', reason);

export const holdExpense = (requestId: string, reason: string) =>
  holdExpenseRequestCallable(requestId, reason);

export const releaseExpense = (requestId: string) =>
  releaseExpenseRequestCallable(requestId);

export const payExpense = (input: {
  requestId: string;
  paidAt: Date;
  method: string;
  reference: string;
  note: string;
}) =>
  markExpenseRequestPaidCallable({
    ...input,
    paidAt: input.paidAt.toISOString(),
  });

export const cancelExpense = (requestId: string) =>
  cancelExpenseRequestCallable(requestId);

export const saveExpenseSettings = (settings: {
  enabled: boolean;
  approvalChain: { title: string; approverUids: string[] }[];
  treasurerUids: string[];
  selfApprovalPolicy: 'block' | 'skip_step';
}) => updateExpenseSettingsCallable(settings);
