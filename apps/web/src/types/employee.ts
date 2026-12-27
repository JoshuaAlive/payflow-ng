export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN';
export type EmploymentStatus = 'ACTIVE' | 'SUSPENDED' | 'ON_LEAVE' | 'TERMINATED';
export type BankVerificationStatus = 'UNVERIFIED' | 'VERIFIED' | 'FAILED';

export interface Department {
  id: string;
  name: string;
  description: string | null;
  isArchived: boolean;
  _count?: {
    employees: number;
    positions: number;
  };
}

export interface Position {
  id: string;
  title: string;
  description: string | null;
  departmentId: string;
  isArchived: boolean;
  department: {
    id: string;
    name: string;
    isArchived: boolean;
  };
  _count?: {
    employees: number;
  };
}

export interface EmployeeBankAccountSummary {
  id: string;
  bankName: string;
  bankCode: string;
  accountName: string;
  accountNumberLast4: string;
  maskedAccountNumber: string;
  verificationStatus: BankVerificationStatus;
  isPrimary?: boolean;
  isActive?: boolean;
  createdAt?: string;
}

export interface Employee {
  id: string;
  employeeNumber: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  email: string;
  phone: string | null;
  residentialAddress: string | null;
  departmentId: string | null;
  positionId: string | null;
  employmentType: EmploymentType;
  employmentDate: string;
  employmentStatus: EmploymentStatus;
  terminatedAt: string | null;
  department: { id: string; name: string; isArchived: boolean } | null;
  position: { id: string; title: string } | null;
  primaryBankAccount: EmployeeBankAccountSummary | null;
  bankAccountHistory?: EmployeeBankAccountSummary[];
}

export const EMPLOYMENT_STATUS_LABELS: Record<EmploymentStatus, string> = {
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  ON_LEAVE: 'On leave',
  TERMINATED: 'Terminated',
};

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACT: 'Contract',
  INTERN: 'Intern',
};
