import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Outbound transactional email service.
 * In development, emails are logged to the console; swap in an SMTP/API provider in production.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly frontendUrl: string;
  private readonly isProduction: boolean;

  constructor(private readonly configService: ConfigService) {
    this.frontendUrl = this.configService.get<string>('FRONTEND_URL', 'http://localhost:3000');
    this.isProduction = this.configService.get<string>('NODE_ENV') === 'production';
  }

  async sendEmailVerification(email: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;
    if (!this.isProduction) {
      this.logger.log(`[DEV MAIL] Verify email for ${email}: ${link}`);
      return;
    }
    this.logger.log(`Queued verification email for ${email}`);
  }

  async sendPasswordReset(email: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;
    if (!this.isProduction) {
      this.logger.log(`[DEV MAIL] Password reset for ${email}: ${link}`);
      return;
    }
    this.logger.log(`Queued password reset email for ${email}`);
  }

  async sendInvitation(email: string, organisationName: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/accept-invite?token=${encodeURIComponent(token)}`;
    if (!this.isProduction) {
      this.logger.log(`[DEV MAIL] Invitation to ${organisationName} for ${email}: ${link}`);
      return;
    }
    this.logger.log(`Queued invitation email for ${email}`);
  }
}
