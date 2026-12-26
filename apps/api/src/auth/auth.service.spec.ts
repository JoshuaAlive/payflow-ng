import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../notifications/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock };
    session: { create: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  };
  let jwtService: { signAsync: jest.Mock };
  let auditService: { record: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), update: jest.fn() },
      session: { create: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    };
    jwtService = {
      signAsync: jest
        .fn()
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token'),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };

    const configValues: Record<string, string | number> = {
      JWT_ACCESS_SECRET: 'test-access-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret',
      JWT_ACCESS_TTL_SECONDS: 900,
      JWT_REFRESH_TTL_SECONDS: 604800,
    };

    const configService = {
      getOrThrow: (key: string) => configValues[key],
      get: (key: string, fallback: unknown) => configValues[key] ?? fallback,
    } as unknown as ConfigService;

    const mailService = {
      sendEmailVerification: jest.fn(),
      sendPasswordReset: jest.fn(),
      sendInvitation: jest.fn(),
    } as unknown as MailService;

    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
      configService,
      auditService as unknown as AuditService,
      mailService,
    );
  });

  it('rejects login when password is invalid', async () => {
    const hash = await bcrypt.hash('CorrectPass1', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'ada@acme.ng',
      passwordHash: hash,
      role: Role.ORGANISATION_OWNER,
      status: UserStatus.ACTIVE,
      organisationId: 'org-1',
      organisation: { name: 'Acme Ltd', isActive: true },
    });

    await expect(
      service.login({ email: 'ada@acme.ng', password: 'WrongPassword' }, {}),
    ).rejects.toThrow(UnauthorizedException);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_LOGIN_FAILED' }),
    );
  });

  it('blocks login for suspended users', async () => {
    const hash = await bcrypt.hash('CorrectPass1', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-2',
      email: 'suspended@acme.ng',
      passwordHash: hash,
      role: Role.EMPLOYEE,
      status: UserStatus.SUSPENDED,
      organisationId: 'org-1',
      organisation: { name: 'Acme Ltd', isActive: true },
    });

    await expect(
      service.login({ email: 'suspended@acme.ng', password: 'CorrectPass1' }, {}),
    ).rejects.toThrow(ForbiddenException);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_LOGIN_BLOCKED_SUSPENDED' }),
    );
  });

  it('issues tokens and logs success for active user', async () => {
    const hash = await bcrypt.hash('CorrectPass1', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-3',
      email: 'active@acme.ng',
      firstName: 'Ada',
      lastName: 'Okafor',
      passwordHash: hash,
      role: Role.ORGANISATION_OWNER,
      status: UserStatus.ACTIVE,
      organisationId: 'org-1',
      organisation: { name: 'Acme Ltd', isActive: true },
      emailVerifiedAt: new Date(),
    });
    prisma.session.create.mockResolvedValue({ id: 'session-1' });
    prisma.session.update.mockResolvedValue({});
    prisma.user.update.mockResolvedValue({});

    const result = await service.login(
      { email: 'active@acme.ng', password: 'CorrectPass1' },
      { ipAddress: '127.0.0.1' },
    );

    expect(result.tokens.accessToken).toBe('access-token');
    expect(result.user.email).toBe('active@acme.ng');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_LOGIN_SUCCESS', resourceId: 'session-1' }),
    );
  });
});
