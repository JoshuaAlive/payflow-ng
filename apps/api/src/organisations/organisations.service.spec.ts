import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../auth/types/auth-user.type';
import { PrismaService } from '../prisma/prisma.service';
import { MAX_LOGO_SIZE_BYTES, OrganisationsService } from './organisations.service';

describe('OrganisationsService', () => {
  let service: OrganisationsService;
  let prisma: {
    organisation: { findUnique: jest.Mock; update: jest.Mock };
    user: { count: jest.Mock };
    invitation: { count: jest.Mock };
  };
  let auditService: { record: jest.Mock };

  const ownerOrgA: AuthUser = {
    id: 'user-a',
    sessionId: 'session-a',
    email: 'owner@orga.ng',
    firstName: 'Ada',
    lastName: 'Okafor',
    role: Role.ORGANISATION_OWNER,
    status: UserStatus.ACTIVE,
    organisationId: 'org-a',
    organisationName: 'Org A Ltd',
    emailVerifiedAt: new Date(),
  };

  const userWithoutOrg: AuthUser = {
    ...ownerOrgA,
    organisationId: null,
    organisationName: null,
  };

  beforeEach(() => {
    prisma = {
      organisation: { findUnique: jest.fn(), update: jest.fn() },
      user: { count: jest.fn() },
      invitation: { count: jest.fn() },
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };

    service = new OrganisationsService(
      prisma as unknown as PrismaService,
      auditService as unknown as AuditService,
    );
  });

  it('denies access when actor has no organisation context', async () => {
    await expect(service.getCurrentOrganisation(userWithoutOrg)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('scopes organisation lookup strictly to the authenticated tenant', async () => {
    prisma.organisation.findUnique.mockResolvedValue({
      id: 'org-a',
      name: 'Org A Ltd',
      currency: 'NGN',
    });

    await service.getCurrentOrganisation(ownerOrgA);

    expect(prisma.organisation.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'org-a' },
      }),
    );
  });

  it('scopes dashboard counts strictly to the authenticated tenant', async () => {
    prisma.organisation.findUnique.mockResolvedValue({ id: 'org-a', name: 'Org A Ltd' });
    prisma.user.count.mockResolvedValue(5);
    prisma.invitation.count.mockResolvedValue(2);

    const result = await service.getDashboardSummary(ownerOrgA);

    expect(result.metrics.totalMembers).toBe(5);
    expect(result.metrics.pendingInvitations).toBe(2);
    expect(prisma.user.count).toHaveBeenCalledWith({ where: { organisationId: 'org-a' } });
    expect(prisma.invitation.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organisationId: 'org-a' }),
      }),
    );
  });

  it('rejects unsupported logo file types', async () => {
    const file = {
      mimetype: 'image/svg+xml',
      size: 1024,
      buffer: Buffer.from('<svg></svg>'),
    } as Express.Multer.File;

    await expect(service.uploadLogo(ownerOrgA, file, {})).rejects.toThrow(BadRequestException);
  });

  it('rejects oversized logo files', async () => {
    const file = {
      mimetype: 'image/png',
      size: MAX_LOGO_SIZE_BYTES + 1,
      buffer: Buffer.alloc(10),
    } as Express.Multer.File;

    await expect(service.uploadLogo(ownerOrgA, file, {})).rejects.toThrow(BadRequestException);
  });

  it('blocks path traversal attempts when resolving logo files', async () => {
    await expect(service.resolveLogoFile('../../etc/passwd')).rejects.toThrow(BadRequestException);
  });
});
