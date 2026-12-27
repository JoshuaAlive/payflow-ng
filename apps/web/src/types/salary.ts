export type ComponentCategory = 'EARNING' | 'DEDUCTION';
export type ComponentRecurrence = 'RECURRING' | 'ONE_TIME';
export type PayrollPeriodStatus = 'OPEN' | 'CLOSED';
export type RoundingMode = 'HALF_UP' | 'DOWN' | 'UP';

export interface SalaryComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  recurrence: ComponentRecurrence;
  amount: number;
  isTaxable: boolean;
  isPensionable: boolean;
}

export interface SalaryStructure {
  id: string;
  employeeId: string;
  basicSalary: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  notes: string | null;
  components: SalaryComponent[];
  summary: {
    basicSalary: number;
    totalAllowances: number;
    totalDeductions: number;
    grossSalary: number;
    configuredNetPreview: number;
  };
}

export interface PayrollPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  payDate: string;
  status: PayrollPeriodStatus;
}

export interface PayeBand {
  upTo: number | null;
  rate: number;
}

export interface StatutoryRuleVersion {
  id: string;
  version: number;
  name: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  payeEnabled: boolean;
  payeBands: PayeBand[];
  pensionEnabled: boolean;
  employeePensionRate: string | number;
  employerPensionRate: string | number;
  roundingMode: RoundingMode;
  notes: string | null;
}
