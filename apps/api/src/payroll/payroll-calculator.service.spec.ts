import { ComponentCategory, ComponentRecurrence, RoundingMode } from '@prisma/client';
import { PayrollCalculatorService, StatutoryRuleInput } from './payroll-calculator.service';

describe('PayrollCalculatorService', () => {
  const calculator = new PayrollCalculatorService();

  const standardRule: StatutoryRuleInput = {
    id: 'rule-1',
    version: 1,
    name: 'Nigeria Statutory Test Rule',
    payeEnabled: true,
    payeBands: [
      { upTo: 300000, rate: 7 },
      { upTo: 300000, rate: 11 },
      { upTo: 500000, rate: 15 },
      { upTo: 500000, rate: 19 },
      { upTo: 1600000, rate: 21 },
      { upTo: null, rate: 24 },
    ],
    pensionEnabled: true,
    employeePensionRate: 8,
    employerPensionRate: 10,
    roundingMode: RoundingMode.HALF_UP,
  };

  it('calculates gross, pension, PAYE, other deductions, and net accurately', () => {
    const result = calculator.calculate({
      basicSalary: 200000,
      components: [
        {
          name: 'Housing Allowance',
          category: ComponentCategory.EARNING,
          recurrence: ComponentRecurrence.RECURRING,
          amount: 40000,
          isTaxable: true,
          isPensionable: true,
        },
        {
          name: 'Transport Allowance',
          category: ComponentCategory.EARNING,
          recurrence: ComponentRecurrence.RECURRING,
          amount: 20000,
          isTaxable: true,
          isPensionable: true,
        },
        {
          name: 'Meal Allowance',
          category: ComponentCategory.EARNING,
          recurrence: ComponentRecurrence.RECURRING,
          amount: 10000,
          isTaxable: false,
          isPensionable: false,
        },
        {
          name: 'Salary Advance',
          category: ComponentCategory.DEDUCTION,
          recurrence: ComponentRecurrence.ONE_TIME,
          amount: 5000,
          isTaxable: false,
          isPensionable: false,
        },
      ],
      statutoryRule: standardRule,
    });

    expect(result.grossSalary).toBe(270000);
    // Pensionable = 200k + 40k + 20k = 260,000
    expect(result.pensionableIncomeMonthly).toBe(260000);
    expect(result.employeePension).toBe(20800);
    expect(result.employerPension).toBe(26000);
    // Taxable = 260,000; after employee pension = 239,200/mo = 2,870,400/yr
    // PAYE annual:
    //   300,000 * 7%  = 21,000
    //   300,000 * 11% = 33,000
    //   500,000 * 15% = 75,000
    //   500,000 * 19% = 95,000
    // 1,270,400 * 21% = 266,784
    // Total annual = 490,784 -> monthly = 40,898.67
    expect(result.payeTax).toBe(40898.67);
    expect(result.otherDeductions).toBe(5000);
    expect(result.totalDeductions).toBe(66698.67);
    expect(result.netSalary).toBe(203301.33);
    expect(result.earningsBreakdown).toHaveLength(4);
    expect(result.deductionsBreakdown).toHaveLength(3);
  });

  it('respects disabled PAYE and pension toggles', () => {
    const result = calculator.calculate({
      basicSalary: 100000,
      components: [],
      statutoryRule: {
        ...standardRule,
        payeEnabled: false,
        pensionEnabled: false,
      },
    });

    expect(result.payeTax).toBe(0);
    expect(result.employeePension).toBe(0);
    expect(result.employerPension).toBe(0);
    expect(result.netSalary).toBe(100000);
  });

  it('applies approved attendance adjustments', () => {
    const result = calculator.calculate({
      basicSalary: 100000,
      components: [],
      statutoryRule: { ...standardRule, payeEnabled: false, pensionEnabled: false },
      attendanceBonus: 15000,
      attendanceDeduction: 5000,
    });

    expect(result.grossSalary).toBe(115000);
    expect(result.otherDeductions).toBe(5000);
    expect(result.netSalary).toBe(110000);
  });

  it('applies configured rounding modes correctly', () => {
    expect(calculator.roundMoney(10.005, RoundingMode.HALF_UP)).toBe(10.01);
    expect(calculator.roundMoney(10.009, RoundingMode.DOWN)).toBe(10);
    expect(calculator.roundMoney(10.001, RoundingMode.UP)).toBe(10.01);
  });
});
