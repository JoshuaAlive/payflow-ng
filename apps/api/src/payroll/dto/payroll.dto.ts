import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CalculatePayrollDto {
  @ApiProperty({ description: 'Payroll period UUID to calculate' })
  @IsUUID()
  payrollPeriodId!: string;
}
