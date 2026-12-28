import { Module } from '@nestjs/common';
import { PayslipPdfService } from './payslip-pdf.service';
import { PayslipsController } from './payslips.controller';
import { PayslipsService } from './payslips.service';

@Module({
  controllers: [PayslipsController],
  providers: [PayslipsService, PayslipPdfService],
  exports: [PayslipsService],
})
export class PayslipsModule {}
