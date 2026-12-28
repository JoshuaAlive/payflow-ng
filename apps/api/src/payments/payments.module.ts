import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaystackPaymentProvider } from './providers/paystack-payment.provider';
import { SandboxPaymentProvider } from './providers/sandbox-payment.provider';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, SandboxPaymentProvider, PaystackPaymentProvider],
  exports: [PaymentsService, SandboxPaymentProvider, PaystackPaymentProvider],
})
export class PaymentsModule {}
