import { Role, UserStatus } from '@prisma/client';

export interface JwtPayload {
  sub: string;
  sessionId: string;
  role: Role;
  organisationId: string | null;
  type: 'access' | 'refresh';
}

export interface AuthUser {
  id: string;
  sessionId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  status: UserStatus;
  organisationId: string | null;
  organisationName: string | null;
  emailVerifiedAt: Date | null;
}

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}
