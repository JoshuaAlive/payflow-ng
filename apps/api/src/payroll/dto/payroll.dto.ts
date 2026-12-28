import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';

export class CalculatePayrollDto {
  @ApiProperty({ description: 'Payroll period UUID to calculate' })
  @IsUUID()
  payrollPeriodId!: string;

  @ApiPropertyOptional({ example: 'December 2026 monthly payroll' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}

export class AdjustPayrollItemDto {
  @ApiPropertyOptional({ example: 15000, description: 'One-time bonus or overtime adjustment' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  adjustmentBonus?: number;

  @ApiPropertyOptional({ example: 5000, description: 'One-time absence or penalty deduction' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  adjustmentDeduction?: number;

  @ApiPropertyOptional({ example: 'Approved December overtime' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  adjustmentNote?: string;
}

export class CancelPayrollRunDto {
  @ApiPropertyOptional({ example: 'Created for wrong payroll period' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  reason?: string;
}

export class ApprovePayrollRunDto {
  @ApiPropertyOptional({ example: 'Reviewed and approved for payout.' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  comment?: string;
}

export class RejectPayrollRunDto {
  @ApiProperty({ example: 'Overtime allowance missing for Engineering team.' })
  @IsString()
  @MinLength(5, { message: 'Please provide a rejection reason (at least 5 characters).' })
  @MaxLength(500)
  reason!: string;
}
