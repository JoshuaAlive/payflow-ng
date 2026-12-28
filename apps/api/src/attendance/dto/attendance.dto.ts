import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttendanceStatus, LeaveStatus, LeaveType } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class RecordAttendanceDto {
  @ApiProperty()
  @IsUUID()
  employeeId!: string;

  @ApiProperty({ example: '2026-12-28' })
  @IsDateString()
  date!: string;

  @ApiPropertyOptional({ example: '08:55' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  clockIn?: string;

  @ApiPropertyOptional({ example: '17:10' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  clockOut?: string;

  @ApiPropertyOptional({ example: 1.5 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(24)
  overtimeHours?: number;

  @ApiPropertyOptional({ enum: AttendanceStatus, default: AttendanceStatus.PRESENT })
  @IsOptional()
  @IsEnum(AttendanceStatus)
  status?: AttendanceStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}

export class CreateLeaveRequestDto {
  @ApiPropertyOptional({ description: 'Required when HR creates on behalf of an employee' })
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiProperty({ enum: LeaveType, example: LeaveType.ANNUAL })
  @IsEnum(LeaveType)
  leaveType!: LeaveType;

  @ApiProperty({ example: '2027-01-10' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2027-01-14' })
  @IsDateString()
  endDate!: string;

  @ApiProperty({ example: 'Family vacation' })
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class ReviewLeaveRequestDto {
  @ApiProperty({ enum: [LeaveStatus.APPROVED, LeaveStatus.REJECTED] })
  @IsEnum(LeaveStatus)
  status!: LeaveStatus;

  @ApiPropertyOptional({ example: 'Approved by department head' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  reviewNote?: string;
}
