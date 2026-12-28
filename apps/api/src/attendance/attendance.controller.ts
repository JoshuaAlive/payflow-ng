import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LeaveStatus, Role } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthUser } from '../auth/types/auth-user.type';
import { AttendanceService } from './attendance.service';
import {
  CreateLeaveRequestDto,
  RecordAttendanceDto,
  ReviewLeaveRequestDto,
} from './dto/attendance.dto';

@ApiTags('Attendance & Leave')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('my')
  @ApiOperation({ summary: 'List attendance records for the signed-in employee' })
  listMyAttendance(@CurrentUser() user: AuthUser) {
    return this.attendanceService.listMyAttendance(user);
  }

  @Get()
  @Roles(
    Role.ORGANISATION_OWNER,
    Role.COMPANY_ADMIN,
    Role.HR_OFFICER,
    Role.PAYROLL_OFFICER,
    Role.MANAGER_APPROVER,
  )
  @ApiOperation({ summary: 'List attendance records in the current organisation' })
  listAttendance(@CurrentUser() user: AuthUser, @Query('employeeId') employeeId?: string) {
    return this.attendanceService.listAttendance(user, employeeId);
  }

  @Post()
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER)
  @ApiOperation({ summary: 'Record or update employee attendance for a date' })
  recordAttendance(
    @CurrentUser() user: AuthUser,
    @Body() dto: RecordAttendanceDto,
    @Req() req: Request,
  ) {
    return this.attendanceService.recordAttendance(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Get('leave/my')
  @ApiOperation({ summary: 'List leave requests for the signed-in employee' })
  listMyLeave(@CurrentUser() user: AuthUser) {
    return this.attendanceService.listMyLeaveRequests(user);
  }

  @Get('leave')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'List leave requests in the current organisation' })
  listLeave(@CurrentUser() user: AuthUser, @Query('status') status?: LeaveStatus) {
    return this.attendanceService.listLeaveRequests(user, status);
  }

  @Post('leave')
  @ApiOperation({ summary: 'Submit a leave request' })
  createLeave(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateLeaveRequestDto,
    @Req() req: Request,
  ) {
    return this.attendanceService.createLeaveRequest(user, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Patch('leave/:id/review')
  @Roles(Role.ORGANISATION_OWNER, Role.COMPANY_ADMIN, Role.HR_OFFICER, Role.MANAGER_APPROVER)
  @ApiOperation({ summary: 'Approve or reject a pending leave request' })
  reviewLeave(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ReviewLeaveRequestDto,
    @Req() req: Request,
  ) {
    return this.attendanceService.reviewLeaveRequest(user, id, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
