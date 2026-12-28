import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { SandboxPaymentProvider } from './providers/sandbox-payment.provider';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, SandboxPaymentProvider],
  exports: [PaymentsService, SandboxPaymentProvider],
})
export class PaymentsModule {}
