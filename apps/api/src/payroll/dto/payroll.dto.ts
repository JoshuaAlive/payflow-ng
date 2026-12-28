import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';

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
