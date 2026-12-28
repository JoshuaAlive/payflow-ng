import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvitationStatus, PaymentProvider, UserStatus } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { AuditService } from '../audit/audit.service';
import { AuthUser, RequestMetadata } from '../auth/types/auth-user.type';
import { EncryptionService } from '../common/crypto/encryption.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateOrganisationDto, UpdatePaymentSettingsDto } from './dto/update-organisation.dto';

export const LOGO_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'logos');
export const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_LOGO_MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

@Injectable()
export class OrganisationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly encryptionService?: EncryptionService,
  ) {}

  async getCurrentOrganisation(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);
    const organisation = await this.prisma.organisation.findUnique({
      where: { id: orgId },
      select: {
        id: true,
        code: true,
        name: true,
        email: true,
        phone: true,
        address: true,
        registrationNumber: true,
        logoUrl: true,
        country: true,
        currency: true,
        timezone: true,
        payrollFrequency: true,
        defaultPayDay: true,
        paymentProvider: true,
        paystackKeyLast4: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!organisation) {
      throw new NotFoundException('Organisation not found');
    }

    return {
      ...organisation,
      paystackConfigured: Boolean(organisation.paystackKeyLast4),
      paystackKeyMasked: organisation.paystackKeyLast4
        ? `sk_••••••${organisation.paystackKeyLast4}`
        : null,
    };
  }

  async getDashboardSummary(actor: AuthUser) {
    const orgId = this.requireOrganisationId(actor);

    const [organisation, totalMembers, activeMembers, suspendedMembers, pendingInvitations] =
      await Promise.all([
        this.getCurrentOrganisation(actor),
        this.prisma.user.count({ where: { organisationId: orgId } }),
        this.prisma.user.count({
          where: { organisationId: orgId, status: UserStatus.ACTIVE },
        }),
        this.prisma.user.count({
          where: { organisationId: orgId, status: UserStatus.SUSPENDED },
        }),
        this.prisma.invitation.count({
          where: {
            organisationId: orgId,
            status: InvitationStatus.PENDING,
            expiresAt: { gt: new Date() },
          },
        }),
      ]);

    return {
      organisation,
      metrics: {
        totalMembers,
        activeMembers,
        suspendedMembers,
        pendingInvitations,
      },
    };
  }

  async updateCurrentOrganisation(
    actor: AuthUser,
    dto: UpdateOrganisationDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    const existing = await this.getCurrentOrganisation(actor);

    const data = {
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
      ...(dto.email !== undefined ? { email: dto.email.trim().toLowerCase() } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
      ...(dto.address !== undefined ? { address: dto.address.trim() || null } : {}),
      ...(dto.registrationNumber !== undefined
        ? { registrationNumber: dto.registrationNumber.trim() || null }
        : {}),
      ...(dto.country !== undefined ? { country: dto.country.trim() } : {}),
      ...(dto.currency !== undefined ? { currency: dto.currency.trim().toUpperCase() } : {}),
      ...(dto.timezone !== undefined ? { timezone: dto.timezone.trim() } : {}),
      ...(dto.payrollFrequency !== undefined ? { payrollFrequency: dto.payrollFrequency } : {}),
      ...(dto.defaultPayDay !== undefined ? { defaultPayDay: dto.defaultPayDay } : {}),
    };

    const updated = await this.prisma.organisation.update({
      where: { id: orgId },
      data,
      select: {
        id: true,
        code: true,
        name: true,
        email: true,
        phone: true,
        address: true,
        registrationNumber: true,
        logoUrl: true,
        country: true,
        currency: true,
        timezone: true,
        payrollFrequency: true,
        defaultPayDay: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'ORGANISATION_UPDATED',
      resourceType: 'Organisation',
      resourceId: orgId,
      previousValues: {
        name: existing.name,
        email: existing.email,
        currency: existing.currency,
        timezone: existing.timezone,
        payrollFrequency: existing.payrollFrequency,
        defaultPayDay: existing.defaultPayDay,
      },
      newValues: data,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async uploadLogo(actor: AuthUser, file: Express.Multer.File | undefined, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);

    if (!file) {
      throw new BadRequestException('Please select an image file to upload');
    }

    const ext = ALLOWED_LOGO_MIME_TO_EXT[file.mimetype];
    if (!ext) {
      throw new BadRequestException('Only PNG, JPEG, and WEBP images are allowed');
    }

    if (file.size > MAX_LOGO_SIZE_BYTES) {
      throw new BadRequestException('Logo image must be 2 MB or smaller');
    }

    await fs.mkdir(LOGO_UPLOAD_DIR, { recursive: true });
    const filename = `${orgId}-${randomUUID()}${ext}`;
    const destination = path.join(LOGO_UPLOAD_DIR, filename);
    await fs.writeFile(destination, file.buffer);

    const logoUrl = `/api/v1/organisations/logo/${filename}`;
    const updated = await this.prisma.organisation.update({
      where: { id: orgId },
      data: { logoUrl },
      select: { id: true, logoUrl: true },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'ORGANISATION_LOGO_UPDATED',
      resourceType: 'Organisation',
      resourceId: orgId,
      newValues: { logoUrl },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return updated;
  }

  async updatePaymentSettings(
    actor: AuthUser,
    dto: UpdatePaymentSettingsDto,
    meta: RequestMetadata,
  ) {
    const orgId = this.requireOrganisationId(actor);
    if (!this.encryptionService) {
      throw new BadRequestException('Encryption service is unavailable');
    }

    if (
      dto.paymentProvider &&
      dto.paymentProvider !== PaymentProvider.SANDBOX &&
      dto.paymentProvider !== PaymentProvider.PAYSTACK
    ) {
      throw new BadRequestException(
        `Provider ${dto.paymentProvider} is not yet supported. Choose PAYSTACK or SANDBOX.`,
      );
    }

    const updateData: {
      paymentProvider?: PaymentProvider;
      paystackSecretKeyEncrypted?: string;
      paystackKeyLast4?: string;
    } = {};

    if (dto.paymentProvider !== undefined) {
      updateData.paymentProvider = dto.paymentProvider;
    }

    if (dto.paystackSecretKey) {
      const trimmed = dto.paystackSecretKey.trim();
      updateData.paystackSecretKeyEncrypted = this.encryptionService.encrypt(trimmed);
      updateData.paystackKeyLast4 = trimmed.slice(-4);
    }

    await this.prisma.organisation.update({
      where: { id: orgId },
      data: updateData,
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'ORGANISATION_PAYMENT_SETTINGS_UPDATED',
      resourceType: 'Organisation',
      resourceId: orgId,
      newValues: {
        paymentProvider: dto.paymentProvider,
        paystackKeyUpdated: Boolean(dto.paystackSecretKey),
        paystackKeyLast4: updateData.paystackKeyLast4,
      },
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.getCurrentOrganisation(actor);
  }

  async disconnectPaystack(actor: AuthUser, meta: RequestMetadata) {
    const orgId = this.requireOrganisationId(actor);

    await this.prisma.organisation.update({
      where: { id: orgId },
      data: {
        paymentProvider: PaymentProvider.SANDBOX,
        paystackSecretKeyEncrypted: null,
        paystackKeyLast4: null,
      },
    });

    await this.auditService.record({
      organisationId: orgId,
      userId: actor.id,
      action: 'ORGANISATION_PAYSTACK_DISCONNECTED',
      resourceType: 'Organisation',
      resourceId: orgId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return this.getCurrentOrganisation(actor);
  }

  async resolveLogoFile(filename: string): Promise<string> {
    if (!/^[a-f0-9-]+\.(png|jpg|webp)$/i.test(filename)) {
      throw new BadRequestException('Invalid logo filename');
    }

    const resolved = path.join(LOGO_UPLOAD_DIR, filename);
    try {
      await fs.access(resolved);
    } catch {
      throw new NotFoundException('Logo not found');
    }
    return resolved;
  }

  private requireOrganisationId(actor: AuthUser): string {
    if (!actor.organisationId) {
      throw new ForbiddenException('You must belong to an organisation to access this resource');
    }
    return actor.organisationId;
  }
}
