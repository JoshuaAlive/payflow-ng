import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Outbound transactional email service powered by Brevo's REST API
 * (https://api.brevo.com/v3/smtp/email — no extra SDK required).
 * In development without BREVO_API_KEY, links are logged for local testing.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly frontendUrl: string;
  private readonly isProduction: boolean;
  private readonly brevoApiKey?: string;
  private readonly senderName: string;
  private readonly senderEmail: string;

  constructor(private readonly configService: ConfigService) {
    this.frontendUrl = this.configService.get<string>('FRONTEND_URL', 'http://localhost:3000');
    this.isProduction = this.configService.get<string>('NODE_ENV') === 'production';
    this.brevoApiKey = this.configService.get<string>('BREVO_API_KEY');
    this.senderName = this.configService.get<string>('EMAIL_FROM_NAME', 'PayFlow');
    this.senderEmail = this.configService.get<string>('EMAIL_FROM_ADDRESS', 'noreply@payflow.app');
  }

  async sendEmailVerification(email: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;
    await this.dispatch(
      email,
      'Verify your PayFlow email address',
      `<p>Welcome to PayFlow.</p><p>Please verify your email address by clicking the link below:</p><p><a href="${link}">${link}</a></p>`,
      `[DEV MAIL] Verify email for ${email}: ${link}`,
    );
  }

  async sendPasswordReset(email: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await this.dispatch(
      email,
      'Reset your PayFlow password',
      `<p>We received a request to reset your PayFlow password.</p><p>Reset it here:</p><p><a href="${link}">${link}</a></p>`,
      `[DEV MAIL] Password reset for ${email}: ${link}`,
    );
  }

  async sendInvitation(email: string, organisationName: string, token: string): Promise<void> {
    const link = `${this.frontendUrl}/accept-invite?token=${encodeURIComponent(token)}`;
    await this.dispatch(
      email,
      `You are invited to join ${organisationName} on PayFlow`,
      `<p>You have been invited to join <strong>${organisationName}</strong> on PayFlow.</p><p>Accept your invitation here:</p><p><a href="${link}">${link}</a></p>`,
      `[DEV MAIL] Invitation to ${organisationName} for ${email}: ${link}`,
    );
  }

  private async dispatch(
    to: string,
    subject: string,
    htmlContent: string,
    devLogMessage: string,
  ): Promise<void> {
    if (!this.brevoApiKey) {
      if (this.isProduction) {
        this.logger.error(
          `BREVO_API_KEY is not configured in production; email "${subject}" to ${to} was NOT sent.`,
        );
        return;
      }
      this.logger.log(devLogMessage);
      return;
    }

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': this.brevoApiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: this.senderName,
          email: this.senderEmail,
        },
        to: [{ email: to }],
        subject,
        htmlContent,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'unknown error');
      this.logger.error(
        `Failed to send email via Brevo "${subject}" to ${to}: ${response.status} ${errorText}`,
      );
      throw new Error(`Brevo email delivery failed with status ${response.status}`);
    }

    this.logger.log(`Sent email via Brevo "${subject}" to ${to}`);
  }
}
