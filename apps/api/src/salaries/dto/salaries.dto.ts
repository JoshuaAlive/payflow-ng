import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ComponentCategory, ComponentRecurrence, RoundingMode } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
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
  ValidateNested,
} from 'class-validator';

export class SalaryComponentInputDto {
  @ApiProperty({ example: 'Housing Allowance' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ enum: ComponentCategory, example: ComponentCategory.EARNING })
  @IsEnum(ComponentCategory)
  category!: ComponentCategory;

  @ApiPropertyOptional({ enum: ComponentRecurrence, default: ComponentRecurrence.RECURRING })
  @IsOptional()
  @IsEnum(ComponentRecurrence)
  recurrence?: ComponentRecurrence;

  @ApiProperty({ example: 40000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isTaxable?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPensionable?: boolean;
}

export class CreateSalaryStructureDto {
  @ApiProperty()
  @IsUUID()
  employeeId!: string;

  @ApiProperty({ example: 200000 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  basicSalary!: number;

  @ApiProperty({ example: '2026-01-01' })
  @IsDateString()
  effectiveFrom!: string;

  @ApiPropertyOptional({ example: 'Annual salary review' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;

  @ApiPropertyOptional({ type: [SalaryComponentInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SalaryComponentInputDto)
  components?: SalaryComponentInputDto[];
}

export class CreatePayrollPeriodDto {
  @ApiProperty({ example: 'December 2026' })
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  name!: string;

  @ApiProperty({ example: '2026-12-01' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-31' })
  @IsDateString()
  endDate!: string;

  @ApiProperty({ example: '2026-12-25' })
  @IsDateString()
  payDate!: string;
}

export class PayeBandDto {
  @ApiPropertyOptional({
    example: 300000,
    description: 'Annual upper limit for this band, or null for unlimited top band',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  upTo?: number | null;

  @ApiProperty({ example: 7, description: 'Percentage tax rate (0–100)' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  rate!: number;
}

export class CreateStatutoryRuleDto {
  @ApiProperty({ example: 'Nigeria Statutory Rules 2026' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({ example: '2026-01-01' })
  @IsDateString()
  effectiveFrom!: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  payeEnabled?: boolean;

  @ApiProperty({ type: [PayeBandDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PayeBandDto)
  payeBands!: PayeBandDto[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  pensionEnabled?: boolean;

  @ApiPropertyOptional({ example: 8 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  employeePensionRate?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  employerPensionRate?: number;

  @ApiPropertyOptional({ enum: RoundingMode, default: RoundingMode.HALF_UP })
  @IsOptional()
  @IsEnum(RoundingMode)
  roundingMode?: RoundingMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}
