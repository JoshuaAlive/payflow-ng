import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { CalculatePayrollDto } from './dto/payroll.dto';
import { PayrollService } from './payroll.service';

@ApiTags('Payroll Calculation')
@ApiBearerAuth()
@Controller('payroll')
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get('runs')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'List payroll runs for the current organisation' })
  listRuns(@CurrentUser() user: AuthUser) {
    return this.payrollService.listRuns(user);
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
}
