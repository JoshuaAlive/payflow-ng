export type PayrollRunStatus =
  | 'DRAFT'
  | 'PROCESSING'
  | 'READY_FOR_REVIEW'
  | 'SUBMITTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PAYMENT_PROCESSING'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'CANCELLED';

export interface CalculationIssue {
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  code: 'MISSING_SALARY_STRUCTURE' | 'MISSING_BANK_ACCOUNT';
  message: string;
  blocking: boolean;
}

export interface BreakdownLine {
  name: string;
  amount: number;
  type: 'BASIC' | 'EARNING' | 'DEDUCTION' | 'STATUTORY' | 'EMPLOYER_CONTRIBUTION';
}

export interface PayrollItem {
  id: string;
  employeeId: string;
  basicSalary: number;
  totalAllowances: number;
  grossSalary: number;
  payeTax: number;
  employeePension: number;
  employerPension: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  adjustmentBonus?: number;
  adjustmentDeduction?: number;
  adjustmentNote?: string | null;
  earningsBreakdown: BreakdownLine[];
  deductionsBreakdown: BreakdownLine[];
  employee: {
    id: string;
    employeeNumber: string;
    firstName: string;
    lastName: string;
    email: string;
    department: { name: string } | null;
  };
}

export interface PayrollRun {
  id: string;
  payrollPeriodId: string;
  statutoryRuleId: string;
  preparedById: string;
  status: PayrollRunStatus;
  employeeCount: number;
  totalGross: number;
  totalTax: number;
  totalEmployeePension: number;
  totalEmployerPension: number;
  totalOtherDeductions: number;
  totalDeductions: number;
  totalNet: number;
  calculationIssues: CalculationIssue[] | null;
  calculatedAt: string;
  submittedAt?: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  payrollPeriod: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    payDate: string;
  };
  statutoryRule: {
    id: string;
    name: string;
    version: number;
  };
  preparedBy: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  approvedBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  } | null;
  approvals?: Array<{
    id: string;
    decision: 'APPROVED' | 'REJECTED';
    comment: string | null;
    decidedAt: string;
    reviewer: {
      id: string;
      firstName: string;
      lastName: string;
      email: string;
    };
  }>;
  items?: PayrollItem[];
}

export const PAYROLL_STATUS_LABELS: Record<PayrollRunStatus, string> = {
  DRAFT: 'Draft',
  PROCESSING: 'Processing',
  READY_FOR_REVIEW: 'Ready for review',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  PAYMENT_PROCESSING: 'Payment processing',
  PARTIALLY_PAID: 'Partially paid',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};
