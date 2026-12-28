import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentProvider, PayrollFrequency } from '@prisma/client';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateOrganisationDto {
  @ApiPropertyOptional({ example: 'Acme Logistics Ltd' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ example: 'payroll@acmelogistics.ng' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+2348012345678' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: '12 Adeola Odeku Street, Victoria Island, Lagos' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  address?: string;

  @ApiPropertyOptional({ example: 'RC-1234567' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  registrationNumber?: string;

  @ApiPropertyOptional({ example: 'Nigeria' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional({ example: 'NGN' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(10)
  currency?: string;

  @ApiPropertyOptional({ example: 'Africa/Lagos' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional({ enum: PayrollFrequency, example: PayrollFrequency.MONTHLY })
  @IsOptional()
  @IsEnum(PayrollFrequency)
  payrollFrequency?: PayrollFrequency;

  @ApiPropertyOptional({ example: 25, minimum: 1, maximum: 31 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  defaultPayDay?: number;
}

export class UpdatePaymentSettingsDto {
  @ApiPropertyOptional({ enum: [PaymentProvider.SANDBOX, PaymentProvider.PAYSTACK] })
  @IsOptional()
  @IsEnum(PaymentProvider)
  paymentProvider?: PaymentProvider;

  @ApiPropertyOptional({
    description: 'Organisation Paystack secret key (sk_test_... or sk_live_...)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^sk_(test|live)_[A-Za-z0-9]+$/, {
    message: 'Paystack secret key must start with sk_test_ or sk_live_',
  })
  paystackSecretKey?: string;
}
