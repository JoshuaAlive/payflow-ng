import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InvitationStatus, Role, TokenType, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../notifications/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  BCRYPT_SALT_ROUNDS,
  generateOpaqueToken,
  generateOrganisationCode,
  hashToken,
} from './constants/auth.constants';
import {
  AcceptInvitationDto,
  ChangePasswordDto,
  CreateInvitationDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterOwnerDto,
  ResendVerificationDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { AuthUser, JwtPayload, RequestMetadata } from './types/auth-user.type';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlSeconds: number;
  private readonly emailVerificationTtlMinutes: number;
  private readonly passwordResetTtlMinutes: number;
  private readonly invitationTtlMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
  ) {
    this.accessSecret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.refreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    this.accessTtlSeconds = this.configService.get<number>('JWT_ACCESS_TTL_SECONDS', 900);
    this.refreshTtlSeconds = this.configService.get<number>('JWT_REFRESH_TTL_SECONDS', 604800);
    this.emailVerificationTtlMinutes = this.configService.get<number>(
      'EMAIL_VERIFICATION_TTL_MINUTES',
      1440,
    );
    this.passwordResetTtlMinutes = this.configService.get<number>('PASSWORD_RESET_TTL_MINUTES', 60);
    this.invitationTtlMinutes = this.configService.get<number>('INVITATION_TTL_MINUTES', 10080);
  }

  async registerOwner(dto: RegisterOwnerDto, meta: RequestMetadata) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);
    const rawVerificationToken = generateOpaqueToken();
    const verificationTokenHash = hashToken(rawVerificationToken);
    const verificationExpiry = new Date(Date.now() + this.emailVerificationTtlMinutes * 60_000);

    const { organisation, user } = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organisation.create({
        data: {
          code: generateOrganisationCode(dto.organisationName),
          name: dto.organisationName.trim(),
          email: dto.organisationEmail.trim().toLowerCase(),
          phone: dto.organisationPhone?.trim(),
        },
      });

      const createdUser = await tx.user.create({
        data: {
          organisationId: org.id,
          email,
          passwordHash,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          role: Role.ORGANISATION_OWNER,
          status: UserStatus.PENDING_VERIFICATION,
        },
      });

      await tx.verificationToken.create({
        data: {
          userId: createdUser.id,
          type: TokenType.EMAIL_VERIFICATION,
          tokenHash: verificationTokenHash,
          expiresAt: verificationExpiry,
        },
      });

      return { organisation: org, user: createdUser };
    });

    await this.mailService.sendEmailVerification(user.email, rawVerificationToken);

    await this.auditService.record({
      organisationId: organisation.id,
      userId: user.id,
      action: 'AUTH_OWNER_REGISTERED',
      resourceType: 'User',
      resourceId: user.id,
      newValues: {
        email: user.email,
        role: user.role,
        organisationCode: organisation.code,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      message: 'Account created. Please check your email to verify your address before signing in.',
      organisation: {
        id: organisation.id,
        code: organisation.code,
        name: organisation.name,
      },
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        status: user.status,
      },
    };
  }

  async login(
    dto: LoginDto,
    meta: RequestMetadata,
  ): Promise<{ user: AuthUser; tokens: TokenPair }> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { organisation: { select: { name: true, isActive: true } } },
    });

    if (!user) {
      await this.auditService.record({
        action: 'AUTH_LOGIN_FAILED',
        newValues: { email, reason: 'USER_NOT_FOUND' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await this.auditService.record({
        organisationId: user.organisationId,
        userId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user.id,
        newValues: { reason: 'INVALID_PASSWORD' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status === UserStatus.SUSPENDED) {
      await this.auditService.record({
        organisationId: user.organisationId,
        userId: user.id,
        action: 'AUTH_LOGIN_BLOCKED_SUSPENDED',
        resourceType: 'User',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new ForbiddenException('Your account has been suspended. Contact an administrator.');
    }

    if (user.organisation && !user.organisation.isActive) {
      throw new ForbiddenException('Your organisation account is currently inactive.');
    }

    const session = await this.createSession(user.id, user.role, user.organisationId, meta);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.auditService.record({
      organisationId: user.organisationId,
      userId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'Session',
      resourceId: session.sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      user: {
        id: user.id,
        sessionId: session.sessionId,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        status: user.status,
        organisationId: user.organisationId,
        organisationName: user.organisation?.name ?? null,
        emailVerifiedAt: user.emailVerifiedAt,
      },
      tokens: session.tokens,
    };
  }

  async refreshTokens(
    rawRefreshToken: string | undefined,
    meta: RequestMetadata,
  ): Promise<{ user: AuthUser; tokens: TokenPair }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token required');
    }

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(rawRefreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedException('Invalid token type');
    }

    const session = await this.prisma.session.findUnique({
      where: { id: payload.sessionId },
      include: {
        user: { include: { organisation: { select: { name: true, isActive: true } } } },
      },
    });

    const incomingHash = hashToken(rawRefreshToken);
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      session.refreshTokenHash !== incomingHash
    ) {
      if (session && !session.revokedAt) {
        await this.prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
      }
      throw new UnauthorizedException('Session has expired or been revoked');
    }

    if (session.user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenException('Your account has been suspended');
    }

    const tokens = await this.issueTokenPair(
      session.id,
      session.user.id,
      session.user.role,
      session.user.organisationId,
    );

    await this.prisma.session.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: hashToken(tokens.refreshToken),
        expiresAt: new Date(Date.now() + this.refreshTtlSeconds * 1000),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return {
      user: {
        id: session.user.id,
        sessionId: session.id,
        email: session.user.email,
        firstName: session.user.firstName,
        lastName: session.user.lastName,
        role: session.user.role,
        status: session.user.status,
        organisationId: session.user.organisationId,
        organisationName: session.user.organisation?.name ?? null,
        emailVerifiedAt: session.user.emailVerifiedAt,
      },
      tokens,
    };
  }

  async logout(user: AuthUser, meta: RequestMetadata) {
    await this.prisma.session.updateMany({
      where: { id: user.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.auditService.record({
      organisationId: user.organisationId,
      userId: user.id,
      action: 'AUTH_LOGOUT',
      resourceType: 'Session',
      resourceId: user.sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Signed out successfully' };
  }

  async verifyEmail(dto: VerifyEmailDto, meta: RequestMetadata) {
    const tokenHash = hashToken(dto.token);
    const record = await this.prisma.verificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !record ||
      record.type !== TokenType.EMAIL_VERIFICATION ||
      record.usedAt ||
      record.expiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired verification link');
    }

    await this.prisma.$transaction([
      this.prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: {
          emailVerifiedAt: new Date(),
          status:
            record.user.status === UserStatus.PENDING_VERIFICATION
              ? UserStatus.ACTIVE
              : record.user.status,
        },
      }),
    ]);

    await this.auditService.record({
      organisationId: record.user.organisationId,
      userId: record.userId,
      action: 'AUTH_EMAIL_VERIFIED',
      resourceType: 'User',
      resourceId: record.userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Email address verified successfully. You can now sign in.' };
  }

  async resendVerification(dto: ResendVerificationDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (user && !user.emailVerifiedAt && user.status !== UserStatus.SUSPENDED) {
      const rawToken = generateOpaqueToken();
      await this.prisma.verificationToken.create({
        data: {
          userId: user.id,
          type: TokenType.EMAIL_VERIFICATION,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + this.emailVerificationTtlMinutes * 60_000),
        },
      });
      await this.mailService.sendEmailVerification(user.email, rawToken);
    }

    return {
      message: 'If an unverified account matches that email, a verification link has been sent.',
    };
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: RequestMetadata) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (user && user.status !== UserStatus.SUSPENDED) {
      const rawToken = generateOpaqueToken();
      await this.prisma.verificationToken.create({
        data: {
          userId: user.id,
          type: TokenType.PASSWORD_RESET,
          tokenHash: hashToken(rawToken),
          expiresAt: new Date(Date.now() + this.passwordResetTtlMinutes * 60_000),
        },
      });
      await this.mailService.sendPasswordReset(user.email, rawToken);

      await this.auditService.record({
        organisationId: user.organisationId,
        userId: user.id,
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        resourceType: 'User',
        resourceId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    return {
      message: 'If an account matches that email, a password reset link has been sent.',
    };
  }

  async resetPassword(dto: ResetPasswordDto, meta: RequestMetadata) {
    const tokenHash = hashToken(dto.token);
    const record = await this.prisma.verificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !record ||
      record.type !== TokenType.PASSWORD_RESET ||
      record.usedAt ||
      record.expiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired password reset link');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_SALT_ROUNDS);

    await this.prisma.$transaction([
      this.prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.record({
      organisationId: record.user.organisationId,
      userId: record.userId,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      resourceType: 'User',
      resourceId: record.userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Password updated successfully. Please sign in with your new password.' };
  }

  async changePassword(user: AuthUser, dto: ChangePasswordDto, meta: RequestMetadata) {
    const dbUser = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser) {
      throw new NotFoundException('User not found');
    }

    const valid = await bcrypt.compare(dto.currentPassword, dbUser.passwordHash);
    if (!valid) {
      throw new BadRequestException('Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_SALT_ROUNDS);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      this.prisma.session.updateMany({
        where: { userId: user.id, id: { not: user.sessionId }, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.auditService.record({
      organisationId: user.organisationId,
      userId: user.id,
      action: 'AUTH_PASSWORD_CHANGED',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Password changed successfully' };
  }

  async createInvitation(inviter: AuthUser, dto: CreateInvitationDto, meta: RequestMetadata) {
    if (!inviter.organisationId) {
      throw new ForbiddenException('You must belong to an organisation to invite users');
    }

    if (dto.role === Role.SUPER_ADMIN) {
      throw new ForbiddenException('Cannot invite a Super Administrator from an organisation');
    }

    const email = dto.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new ConflictException('A user with this email already exists');
    }

    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.invitationTtlMinutes * 60_000);

    const invitation = await this.prisma.invitation.create({
      data: {
        organisationId: inviter.organisationId,
        invitedById: inviter.id,
        email,
        role: dto.role,
        tokenHash: hashToken(rawToken),
        expiresAt,
      },
      include: { organisation: { select: { name: true } } },
    });

    await this.mailService.sendInvitation(email, invitation.organisation.name, rawToken);

    await this.auditService.record({
      organisationId: inviter.organisationId,
      userId: inviter.id,
      action: 'AUTH_INVITATION_SENT',
      resourceType: 'Invitation',
      resourceId: invitation.id,
      newValues: { email, role: dto.role },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
    };
  }

  async listInvitations(actor: AuthUser) {
    if (!actor.organisationId) {
      throw new ForbiddenException('You must belong to an organisation to view invitations');
    }

    return this.prisma.invitation.findMany({
      where: { organisationId: actor.organisationId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        acceptedAt: true,
        createdAt: true,
        invitedBy: {
          select: { firstName: true, lastName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async resendInvitation(actor: AuthUser, invitationId: string, meta: RequestMetadata) {
    if (!actor.organisationId) {
      throw new ForbiddenException('You must belong to an organisation to manage invitations');
    }

    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, organisationId: actor.organisationId },
      include: { organisation: { select: { name: true } } },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found in this organisation');
    }

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new BadRequestException('Only pending invitations can be resent');
    }

    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + this.invitationTtlMinutes * 60_000);

    const updated = await this.prisma.invitation.update({
      where: { id: invitation.id },
      data: {
        tokenHash: hashToken(rawToken),
        expiresAt,
      },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
      },
    });

    await this.mailService.sendInvitation(invitation.email, invitation.organisation.name, rawToken);

    await this.auditService.record({
      organisationId: actor.organisationId,
      userId: actor.id,
      action: 'AUTH_INVITATION_RESENT',
      resourceType: 'Invitation',
      resourceId: invitation.id,
      newValues: { email: invitation.email, expiresAt },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async revokeInvitation(actor: AuthUser, invitationId: string, meta: RequestMetadata) {
    if (!actor.organisationId) {
      throw new ForbiddenException('You must belong to an organisation to manage invitations');
    }

    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, organisationId: actor.organisationId },
    });

    if (!invitation) {
      throw new NotFoundException('Invitation not found in this organisation');
    }

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new BadRequestException('Only pending invitations can be revoked');
    }

    const updated = await this.prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: InvitationStatus.REVOKED },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
      },
    });

    await this.auditService.record({
      organisationId: actor.organisationId,
      userId: actor.id,
      action: 'AUTH_INVITATION_REVOKED',
      resourceType: 'Invitation',
      resourceId: invitation.id,
      newValues: { email: invitation.email, status: InvitationStatus.REVOKED },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async acceptInvitation(dto: AcceptInvitationDto, meta: RequestMetadata) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(dto.token) },
    });

    if (
      !invitation ||
      invitation.status !== InvitationStatus.PENDING ||
      invitation.expiresAt < new Date()
    ) {
      throw new BadRequestException('Invalid or expired invitation link');
    }

    const existingUser = await this.prisma.user.findUnique({ where: { email: invitation.email } });
    if (existingUser) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_SALT_ROUNDS);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          organisationId: invitation.organisationId,
          email: invitation.email,
          passwordHash,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          role: invitation.role,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      });

      await tx.invitation.update({
        where: { id: invitation.id },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: new Date(),
        },
      });

      await tx.employee.updateMany({
        where: {
          organisationId: invitation.organisationId,
          email: invitation.email,
          userId: null,
        },
        data: { userId: created.id },
      });

      return created;
    });

    await this.auditService.record({
      organisationId: invitation.organisationId,
      userId: user.id,
      action: 'AUTH_INVITATION_ACCEPTED',
      resourceType: 'Invitation',
      resourceId: invitation.id,
      newValues: { email: user.email, role: user.role },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      message: 'Invitation accepted. You can now sign in.',
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
    };
  }

  private async createSession(
    userId: string,
    role: Role,
    organisationId: string | null,
    meta: RequestMetadata,
  ): Promise<{ sessionId: string; tokens: TokenPair }> {
    const placeholderHash = hashToken(generateOpaqueToken());
    const session = await this.prisma.session.create({
      data: {
        userId,
        refreshTokenHash: placeholderHash,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt: new Date(Date.now() + this.refreshTtlSeconds * 1000),
      },
    });

    const tokens = await this.issueTokenPair(session.id, userId, role, organisationId);

    await this.prisma.session.update({
      where: { id: session.id },
      data: { refreshTokenHash: hashToken(tokens.refreshToken) },
    });

    return { sessionId: session.id, tokens };
  }

  private async issueTokenPair(
    sessionId: string,
    userId: string,
    role: Role,
    organisationId: string | null,
  ): Promise<TokenPair> {
    const accessPayload: JwtPayload = {
      sub: userId,
      sessionId,
      role,
      organisationId,
      type: 'access',
    };
    const refreshPayload: JwtPayload = {
      sub: userId,
      sessionId,
      role,
      organisationId,
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.accessSecret,
        expiresIn: this.accessTtlSeconds,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.refreshSecret,
        expiresIn: this.refreshTtlSeconds,
      }),
    ]);

    return {
      accessToken,
      refreshToken,
      accessTtlSeconds: this.accessTtlSeconds,
      refreshTtlSeconds: this.refreshTtlSeconds,
    };
  }
}
