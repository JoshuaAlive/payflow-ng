import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { ReportsService } from './reports.service';

@ApiTags('Reports & Analytics')
@ApiBearerAuth()
@Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.PAYROLL_OFFICER, Role.MANAGER_APPROVER)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Get organisation payroll and payment dashboard metrics' })
  dashboard(@CurrentUser() user: AuthUser) {
    return this.reportsService.getDashboardMetrics(user);
  }

  @Get('monthly-payroll')
  @ApiOperation({ summary: 'Get monthly payroll summary report' })
  monthly(@CurrentUser() user: AuthUser) {
    return this.reportsService.getMonthlyPayrollReport(user);
  }

  @Get('department-payroll')
  @ApiOperation({ summary: 'Get payroll totals grouped by department' })
  byDepartment(@CurrentUser() user: AuthUser, @Query('payrollPeriodId') payrollPeriodId?: string) {
    return this.reportsService.getDepartmentPayrollReport(user, payrollPeriodId);
  }

  @Get('export/monthly-csv')
  @ApiOperation({ summary: 'Export monthly payroll report as Excel-compatible CSV' })
  async exportCsv(@CurrentUser() user: AuthUser, @Res() res: Response) {
    const csv = await this.reportsService.exportMonthlyPayrollCsv(user);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="payflow-monthly-payroll.csv"');
    res.send(csv);
  }
}
