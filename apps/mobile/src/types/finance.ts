export type LedgerType =
  | 'dues'
  | 'levy'
  | 'donation'
  | 'fine'
  | 'pledge'
  | 'other'
  | 'payment';
export type LedgerPaidStatus = 'unpaid' | 'partial' | 'paid';

export interface LedgerEntry {
  id: string;
  uid: string;
  type: LedgerType;
  label: string;
  amount: number;
  amountPaid: number;
  dueDate: Date | null;
  paid: boolean;
  paidStatus: LedgerPaidStatus;
  paidAt: Date | null;
  createdAt?: Date | null;
  paymentMethod?: string;
  reference?: string;
  appliedChargeId?: string;
  appliedChargeLabel?: string;
  note: string;
  recordedBy?: string;
  recordedByName?: string;
  recordedByEmail?: string;
  recordedByPhone?: string;
  duesPeriodId?: string;
  reversedAt?: Date | null;
  provider?: 'stripe' | 'paystack';
  /** Set only when a refund was actually raised at the gateway. */
  refundId?: string | null;
}

export interface DuesPeriod {
  id: string;
  name: string;
  amount: number;
  dueDate: Date;
  status: 'active' | 'settled' | 'overdue';
  totalMembers: number;
  paidCount: number;
  createdBy?: string;
  createdByName?: string;
  createdByEmail?: string;
  createdByPhone?: string;
}

export interface FinanceContact {
  email?: string;
  label: string;
  name: string;
  phone?: string;
}
