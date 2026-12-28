import { Controller, Get, Param, ParseUUIDPipe, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { PayslipsService } from './payslips.service';

@ApiTags('Payslips & Employee Self-Service')
@ApiBearerAuth()
@Controller('payslips')
export class PayslipsController {
  constructor(private readonly payslipsService: PayslipsService) {}

  @Get('my/profile')
  @ApiOperation({ summary: 'Get the authenticated employee profile and masked bank account' })
  getMyProfile(@CurrentUser() user: AuthUser) {
    return this.payslipsService.getMyProfile(user);
  }

  @Get('my/salary')
  @ApiOperation({ summary: 'Get the authenticated employee active salary structure' })
  getMySalary(@CurrentUser() user: AuthUser) {
    return this.payslipsService.getMySalary(user);
  }

  @Get('my/payments')
  @ApiOperation({ summary: 'Get the authenticated employee salary payment history' })
  listMyPayments(@CurrentUser() user: AuthUser) {
    return this.payslipsService.listMyPayments(user);
  }

  @Get('my')
  @ApiOperation({
    summary: 'List available payslips from approved payroll runs for the signed-in employee',
  })
  listMyPayslips(@CurrentUser() user: AuthUser) {
    return this.payslipsService.listMyPayslips(user);
  }

  @Get('my/:payrollItemId')
  @ApiOperation({ summary: 'Get a single payslip breakdown owned by the signed-in employee' })
  getMyPayslip(
    @CurrentUser() user: AuthUser,
    @Param('payrollItemId', new ParseUUIDPipe()) payrollItemId: string,
  ) {
    return this.payslipsService.getMyPayslipDetail(user, payrollItemId);
  }

  @Get('my/:payrollItemId/pdf')
  @ApiOperation({ summary: 'Download a PDF payslip owned by the signed-in employee' })
  async downloadMyPayslipPdf(
    @CurrentUser() user: AuthUser,
    @Param('payrollItemId', new ParseUUIDPipe()) payrollItemId: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.payslipsService.generateMyPayslipPdf(
      user,
      payrollItemId,
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  }
}
