import { Injectable } from '@nestjs/common';
import { ComponentCategory, ComponentRecurrence, RoundingMode } from '@prisma/client';

export interface PayeBandRule {
  /** Annual band width (or upper slice), or null for unlimited top band. */
  upTo: number | null;
  /** Percentage rate (e.g. 7 means 7%). */
  rate: number;
}

export interface StatutoryRuleInput {
  id: string;
  version: number;
  name: string;
  payeEnabled: boolean;
  payeBands: PayeBandRule[];
  pensionEnabled: boolean;
  employeePensionRate: number;
  employerPensionRate: number;
  roundingMode: RoundingMode;
}

export interface SalaryComponentInput {
  name: string;
  category: ComponentCategory;
  recurrence: ComponentRecurrence;
  amount: number;
  isTaxable: boolean;
  isPensionable: boolean;
}

export interface CalculationInput {
  basicSalary: number;
  components: SalaryComponentInput[];
  statutoryRule: StatutoryRuleInput;
  /** Optional approved attendance adjustments (added to earnings/deductions). */
  attendanceBonus?: number;
  attendanceDeduction?: number;
}

export interface BreakdownLine {
  name: string;
  amount: number;
  type: 'BASIC' | 'EARNING' | 'DEDUCTION' | 'STATUTORY' | 'EMPLOYER_CONTRIBUTION';
  isTaxable?: boolean;
  isPensionable?: boolean;
}

export interface CalculationResult {
  basicSalary: number;
  totalAllowances: number;
  grossSalary: number;
  taxableIncomeMonthly: number;
  pensionableIncomeMonthly: number;
  payeTax: number;
  employeePension: number;
  employerPension: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  earningsBreakdown: BreakdownLine[];
  deductionsBreakdown: BreakdownLine[];
  employerContributionsBreakdown: BreakdownLine[];
}

/**
 * Pure, deterministic payroll calculation engine.
 * Uses integer kobo/minor-unit math internally where possible and applies
 * the configured RoundingMode from StatutoryRuleVersion (never hardcoded rates).
 */
@Injectable()
export class PayrollCalculatorService {
  roundMoney(value: number, mode: RoundingMode): number {
    const scaled = value * 100;
    const epsilon = 1e-9;

    switch (mode) {
      case RoundingMode.DOWN:
        return Math.floor(scaled + epsilon) / 100;
      case RoundingMode.UP:
        return Math.ceil(scaled - epsilon) / 100;
      case RoundingMode.HALF_UP:
      default:
        return Math.round(scaled + Math.sign(scaled) * epsilon) / 100;
    }
  }

  /**
   * Computes progressive monthly PAYE tax from annualised taxable income
   * using the configured band widths (each `upTo` is a slice width; `null` is unlimited).
   */
  calculateMonthlyPaye(
    monthlyTaxableIncome: number,
    bands: PayeBandRule[],
    mode: RoundingMode,
  ): number {
    if (monthlyTaxableIncome <= 0 || bands.length === 0) {
      return 0;
    }

    let remainingAnnual = monthlyTaxableIncome * 12;
    let annualTax = 0;

    for (const band of bands) {
      if (remainingAnnual <= 0) break;
      const bandSlice = band.upTo === null ? remainingAnnual : Math.min(remainingAnnual, band.upTo);
      if (bandSlice > 0 && band.rate > 0) {
        annualTax += bandSlice * (band.rate / 100);
      }
      remainingAnnual -= bandSlice;
    }

    return this.roundMoney(annualTax / 12, mode);
  }

  calculate(input: CalculationInput): CalculationResult {
    const mode = input.statutoryRule.roundingMode;
    const basicSalary = this.roundMoney(Math.max(0, input.basicSalary), mode);

    const earningsBreakdown: BreakdownLine[] = [
      {
        name: 'Basic Salary',
        amount: basicSalary,
        type: 'BASIC',
        isTaxable: true,
        isPensionable: true,
      },
    ];
    const deductionsBreakdown: BreakdownLine[] = [];

    let totalAllowances = 0;
    let taxableIncomeMonthly = basicSalary;
    let pensionableIncomeMonthly = basicSalary;
    let otherDeductions = 0;

    for (const comp of input.components) {
      const amount = this.roundMoney(Math.max(0, comp.amount), mode);
      if (amount === 0) continue;

      if (comp.category === ComponentCategory.EARNING) {
        totalAllowances += amount;
        if (comp.isTaxable) {
          taxableIncomeMonthly += amount;
        }
        if (comp.isPensionable) {
          pensionableIncomeMonthly += amount;
        }
        earningsBreakdown.push({
          name: comp.name,
          amount,
          type: 'EARNING',
          isTaxable: comp.isTaxable,
          isPensionable: comp.isPensionable,
        });
      } else {
        otherDeductions += amount;
        deductionsBreakdown.push({
          name: comp.name,
          amount,
          type: 'DEDUCTION',
        });
      }
    }

    if (input.attendanceBonus && input.attendanceBonus > 0) {
      const bonus = this.roundMoney(input.attendanceBonus, mode);
      totalAllowances += bonus;
      taxableIncomeMonthly += bonus;
      earningsBreakdown.push({
        name: 'Approved Attendance / Overtime Adjustment',
        amount: bonus,
        type: 'EARNING',
        isTaxable: true,
        isPensionable: false,
      });
    }

    if (input.attendanceDeduction && input.attendanceDeduction > 0) {
      const adj = this.roundMoney(input.attendanceDeduction, mode);
      otherDeductions += adj;
      deductionsBreakdown.push({
        name: 'Approved Absence Adjustment',
        amount: adj,
        type: 'DEDUCTION',
      });
    }

    totalAllowances = this.roundMoney(totalAllowances, mode);
    taxableIncomeMonthly = this.roundMoney(taxableIncomeMonthly, mode);
    pensionableIncomeMonthly = this.roundMoney(pensionableIncomeMonthly, mode);
    otherDeductions = this.roundMoney(otherDeductions, mode);

    const grossSalary = this.roundMoney(basicSalary + totalAllowances, mode);

    const employeePension = input.statutoryRule.pensionEnabled
      ? this.roundMoney(
          pensionableIncomeMonthly * (input.statutoryRule.employeePensionRate / 100),
          mode,
        )
      : 0;

    const employerPension = input.statutoryRule.pensionEnabled
      ? this.roundMoney(
          pensionableIncomeMonthly * (input.statutoryRule.employerPensionRate / 100),
          mode,
        )
      : 0;

    if (employeePension > 0) {
      deductionsBreakdown.push({
        name: `Employee Pension (${input.statutoryRule.employeePensionRate}%)`,
        amount: employeePension,
        type: 'STATUTORY',
      });
    }

    const employerContributionsBreakdown: BreakdownLine[] = [];
    if (employerPension > 0) {
      employerContributionsBreakdown.push({
        name: `Employer Pension (${input.statutoryRule.employerPensionRate}%)`,
        amount: employerPension,
        type: 'EMPLOYER_CONTRIBUTION',
      });
    }

    const payeTaxableBase = Math.max(0, taxableIncomeMonthly - employeePension);
    const payeTax = input.statutoryRule.payeEnabled
      ? this.calculateMonthlyPaye(payeTaxableBase, input.statutoryRule.payeBands, mode)
      : 0;

    if (payeTax > 0) {
      deductionsBreakdown.push({
        name: 'PAYE Tax',
        amount: payeTax,
        type: 'STATUTORY',
      });
    }

    const totalDeductions = this.roundMoney(payeTax + employeePension + otherDeductions, mode);
    const netSalary = this.roundMoney(grossSalary - totalDeductions, mode);

    return {
      basicSalary,
      totalAllowances,
      grossSalary,
      taxableIncomeMonthly,
      pensionableIncomeMonthly,
      payeTax,
      employeePension,
      employerPension,
      otherDeductions,
      totalDeductions,
      netSalary,
      earningsBreakdown,
      deductionsBreakdown,
      employerContributionsBreakdown,
    };
  }
}
