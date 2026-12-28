import { UserRole, UserStatus } from './auth';

export type PayrollFrequency = 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';

export interface Organisation {
  id: string;
  code: string;
  name: string;
  email: string;
  phone: string | null;
  address: string | null;
  registrationNumber: string | null;
  logoUrl: string | null;
  country: string;
  currency: string;
  timezone: string;
  payrollFrequency: PayrollFrequency;
  defaultPayDay: number;
  paymentProvider?: 'SANDBOX' | 'PAYSTACK' | 'FLUTTERWAVE' | 'MONNIFY';
  paystackConfigured?: boolean;
  paystackKeyMasked?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  organisation: Organisation;
  metrics: {
    totalMembers: number;
    activeMembers: number;
    suspendedMembers: number;
    pendingInvitations: number;
  };
}

export interface OrganisationMember {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

export interface OrganisationInvitation {
  id: string;
  email: string;
  role: UserRole;
  status: InvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  invitedBy?: {
    firstName: string;
    lastName: string;
    email: string;
  };
}
