import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PayrollRunStatus, Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import {
  AdjustPayrollItemDto,
  ApprovePayrollRunDto,
  CalculatePayrollDto,
  CancelPayrollRunDto,
  RejectPayrollRunDto,
} from './dto/payroll.dto';
import { PayrollService } from './payroll.service';

@ApiTags('Payroll Processing')
@ApiBearerAuth()
@Controller('payroll')
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get('runs')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'List payroll runs for the current organisation' })
  listRuns(@CurrentUser() user: AuthUser, @Query('status') status?: PayrollRunStatus) {
    return this.payrollService.listRuns(user, status);
  }

  @Get('runs/:id')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'Get a payroll run with employee-level calculation breakdowns' })
  getRun(@CurrentUser() user: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.payrollService.getRun(user, id);
  }

  @Post('calculate')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @ApiOperation({ summary: 'Calculate or recalculate payroll for a selected period' })
  calculate(@CurrentUser() user: AuthUser, @Body() dto: CalculatePayrollDto, @Req() req: Request) {
    return this.payrollService.calculateForPeriod(user, dto.payrollPeriodId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch('runs/:id/items/:itemId/adjust')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @ApiOperation({
    summary: 'Apply a pre-submission bonus or deduction adjustment to an employee item',
  })
  adjustItem(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('itemId', new ParseUUIDPipe()) itemId: string,
    @Body() dto: AdjustPayrollItemDto,
    @Req() req: Request,
  ) {
    return this.payrollService.adjustItem(user, id, itemId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('runs/:id/submit')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Submit a payroll run for managerial approval' })
  submitRun(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.payrollService.submitRun(user, id, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('approvals/pending')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'List payroll runs awaiting managerial approval' })
  listPendingApprovals(@CurrentUser() user: AuthUser) {
    return this.payrollService.listPendingApprovals(user);
  }

  @Post('runs/:id/approve')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.MANAGER_APPROVER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a submitted payroll run (enforces separation of duties)' })
  approveRun(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ApprovePayrollRunDto,
    @Req() req: Request,
  ) {
    return this.payrollService.approveRun(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('runs/:id/reject')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.MANAGER_APPROVER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a submitted payroll run with a required reason' })
  rejectRun(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RejectPayrollRunDto,
    @Req() req: Request,
  ) {
    return this.payrollService.rejectRun(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('runs/:id/cancel')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an unsubmitted payroll run' })
  cancelRun(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelPayrollRunDto,
    @Req() req: Request,
  ) {
    return this.payrollService.cancelRun(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
