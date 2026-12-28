import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentProvider, PaymentStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class InitiatePaymentDto {
  @ApiProperty({ description: 'Approved payroll run UUID' })
  @IsUUID()
  payrollRunId!: string;

  @ApiPropertyOptional({ enum: [PaymentProvider.SANDBOX], default: PaymentProvider.SANDBOX })
  @IsOptional()
  @IsEnum(PaymentProvider)
  provider?: PaymentProvider;
}

export class PaymentWebhookDto {
  @ApiProperty({ example: 'PF-PAY-202612-ABC12345' })
  @IsString()
  paymentReference!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  providerReference?: string;

  @ApiProperty({ enum: PaymentStatus })
  @IsEnum(PaymentStatus)
  status!: PaymentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(250)
  failureReason?: string;
}
