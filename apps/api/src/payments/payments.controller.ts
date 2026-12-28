import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { InitiatePaymentDto, PaymentWebhookDto } from './dto/payments.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments & Transfers')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('banks')
  @ApiBearerAuth()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER, Role.PAYROLL_OFFICER)
  @ApiOperation({
    summary: 'List Nigerian banks from Paystack (uses organisation key if configured)',
  })
  listBanks(@CurrentUser() user: AuthUser) {
    return this.paymentsService.listBanks(user);
  }

  @Get('resolve-account')
  @ApiBearerAuth()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Verify bank account name using Paystack NUBAN resolution' })
  resolveAccount(
    @CurrentUser() user: AuthUser,
    @Query('accountNumber') accountNumber: string,
    @Query('bankCode') bankCode: string,
  ) {
    return this.paymentsService.resolveBankAccount(user, accountNumber, bankCode);
  }

  @Get('batches')
  @ApiBearerAuth()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'List payment batches for the current organisation' })
  listBatches(@CurrentUser() user: AuthUser) {
    return this.paymentsService.listBatches(user);
  }

  @Get('batches/:id')
  @ApiBearerAuth()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'Get payment batch details and individual employee transfers' })
  getBatch(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.paymentsService.getBatch(user, id);
  }

  @Get('batches/:id/reconcile')
  @ApiBearerAuth()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'Reconcile approved payroll items against payment transactions' })
  reconcileBatch(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.paymentsService.reconcileBatch(user, id);
  }

  @Post('initiate')
  @ApiBearerAuth()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Initiate salary payment batch for an approved payroll run (sandbox)' })
  initiate(@CurrentUser() user: AuthUser, @Body() dto: InitiatePaymentDto, @Req() req: Request) {
    return this.paymentsService.initiatePayment(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('transactions/:id/retry')
  @ApiBearerAuth()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retry a single FAILED transfer (never retries successful transfers)' })
  retryTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.paymentsService.retryTransaction(user, id, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Public()
  @Post('webhooks/paystack/:organisationId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive per-organisation HMAC-SHA512 verified Paystack webhook' })
  handleTenantPaystackWebhook(
    @Param('organisationId', new ParseUUIDPipe()) organisationId: string,
    @Headers('x-paystack-signature') signature: string | undefined,
    @Body()
    payload: {
      event?: string;
      data?: { reference?: string; transfer_code?: string; reason?: string };
    },
    @Req() req: Request,
  ) {
    const rawPayload = JSON.stringify(payload);
    return this.paymentsService.handlePaystackWebhook(
      rawPayload,
      signature,
      payload,
      {
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      },
      organisationId,
    );
  }

  @Public()
  @Post('webhooks/sandbox')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive HMAC-verified sandbox payment status webhook' })
  handleSandboxWebhook(
    @Headers('x-payflow-signature') signature: string | undefined,
    @Body() dto: PaymentWebhookDto,
    @Req() req: Request,
  ) {
    const rawPayload = JSON.stringify(dto);
    return this.paymentsService.handleSandboxWebhook(rawPayload, signature, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
