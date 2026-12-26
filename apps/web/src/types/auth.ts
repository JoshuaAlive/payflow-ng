export type UserRole =
  | 'SUPER_ADMIN'
  | 'ORGANISATION_OWNER'
  | 'COMPANY_ADMIN'
  | 'HR_OFFICER'
  | 'PAYROLL_OFFICER'
  | 'MANAGER_APPROVER'
  | 'EMPLOYEE';

export type UserStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';

export interface AuthUser {
  id: string;
  sessionId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: UserStatus;
  organisationId: string | null;
  organisationName: string | null;
  emailVerifiedAt: string | null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Administrator',
  ORGANISATION_OWNER: 'Organisation Owner',
  COMPANY_ADMIN: 'Company Administrator',
  HR_OFFICER: 'HR Officer',
  PAYROLL_OFFICER: 'Payroll Officer',
  MANAGER_APPROVER: 'Manager / Approver',
  EMPLOYEE: 'Employee',
};
