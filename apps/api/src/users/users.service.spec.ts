import { NotFoundException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService (tenant isolation)', () => {
  let service: UsersService;
  let prisma: {
    user: { findMany: jest.Mock; findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditService: { record: jest.Mock };

  const adminOrgA: AuthUser = {
    id: 'admin-a',
    sessionId: 'session-a',
    email: 'admin@orga.ng',
    firstName: 'Ada',
    lastName: 'Okafor',
    role: Role.ORGANISATION_OWNER,
    status: UserStatus.ACTIVE,
    organisationId: 'org-a',
    organisationName: 'Org A Ltd',
    emailVerifiedAt: new Date(),
  };

  beforeEach(() => {
    prisma = {
      user: { findMany: jest.fn(), findFirst: jest.fn() },
      $transaction: jest.fn(),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new UsersService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  it('lists only users belonging to the actor organisation', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await service.listOrganisationUsers(adminOrgA);

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organisationId: 'org-a' },
      }),
    );
  });

  it('prevents modifying a user from another organisation', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(
      service.updateStatus(adminOrgA, 'user-in-org-b', UserStatus.SUSPENDED, {}),
    ).rejects.toThrow(NotFoundException);

    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { id: 'user-in-org-b', organisationId: 'org-a' },
    });
  });

  it('revokes active sessions when suspending a user in the same organisation', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-a2',
      organisationId: 'org-a',
      status: UserStatus.ACTIVE,
      role: Role.EMPLOYEE,
    });

    const txUserUpdate = jest.fn().mockResolvedValue({
      id: 'user-a2',
      status: UserStatus.SUSPENDED,
    });
    const txSessionUpdateMany = jest.fn().mockResolvedValue({ count: 2 });

    prisma.$transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        user: { update: txUserUpdate },
        session: { updateMany: txSessionUpdateMany },
      }),
    );

    await service.updateStatus(adminOrgA, 'user-a2', UserStatus.SUSPENDED, {});

    expect(txSessionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-a2', revokedAt: null },
      }),
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'USER_SUSPENDED', resourceId: 'user-a2' }),
    );
  });
});
