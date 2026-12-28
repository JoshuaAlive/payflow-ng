export type PaymentProvider = 'SANDBOX' | 'PAYSTACK' | 'FLUTTERWAVE' | 'MONNIFY';
export type PaymentBatchStatus = 'PENDING' | 'PROCESSING' | 'PARTIALLY_PAID' | 'PAID' | 'FAILED';
export type PaymentStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'SUCCESSFUL'
  | 'FAILED'
  | 'REVERSED'
  | 'REQUIRES_INVESTIGATION';

export interface PaymentTransaction {
  id: string;
  amount: number;
  paymentReference: string;
  providerReference: string | null;
  status: PaymentStatus;
  failureReason: string | null;
  retryCount: number;
  paidAt: string | null;
  employee: {
    id: string;
    employeeNumber: string;
    firstName: string;
    lastName: string;
  };
  bankAccount: {
    id: string;
    bankName: string;
    bankCode: string;
    accountName: string;
    accountNumberLast4: string;
    maskedAccountNumber: string;
  };
}

export interface PaymentBatch {
  id: string;
  payrollRunId: string;
  provider: PaymentProvider;
  totalAmount: number;
  employeeCount: number;
  status: PaymentBatchStatus;
  createdAt: string;
  payrollRun: {
    id: string;
    status: string;
    totalNet?: number;
    payrollPeriod: {
      id: string;
      name: string;
      payDate: string;
    };
  };
  initiatedBy: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  transactions?: PaymentTransaction[];
}

export interface BatchReconciliation {
  batchId: string;
  approvedItemCount: number;
  transactionCount: number;
  approvedTotal: number;
  successfulTotal: number;
  failedTotal: number;
  investigationTotal: number;
  pendingTotal: number;
  variance: number;
  isReconciled: boolean;
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  PROCESSING: 'Processing',
  SUCCESSFUL: 'Successful',
  FAILED: 'Failed',
  REVERSED: 'Reversed',
  REQUIRES_INVESTIGATION: 'Requires investigation',
};
