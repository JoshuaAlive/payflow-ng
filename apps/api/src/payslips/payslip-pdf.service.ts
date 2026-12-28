import { Injectable } from '@nestjs/common';
import * as PDFDocument from 'pdfkit';

export interface PayslipPdfData {
  organisationName: string;
  organisationEmail: string;
  organisationAddress?: string | null;
  currency: string;
  periodName: string;
  payDate: string;
  employeeName: string;
  employeeNumber: string;
  departmentName?: string | null;
  positionTitle?: string | null;
  paymentStatus: string;
  paymentReference?: string | null;
  basicSalary: number;
  totalAllowances: number;
  grossSalary: number;
  totalDeductions: number;
  netSalary: number;
  earningsBreakdown: Array<{ name: string; amount: number }>;
  deductionsBreakdown: Array<{ name: string; amount: number }>;
}

/**
 * Generates clean, printable PDF payslips from verified backend payroll records.
 */
@Injectable()
export class PayslipPdfService {
  generate(data: PayslipPdfData): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 48 });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const fmt = (amount: number) =>
        `${data.currency} ${amount.toLocaleString('en-NG', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;

      // Header
      doc.fillColor('#14243A').fontSize(20).font('Helvetica-Bold').text('PAYSLIP', 48, 48);
      doc.fontSize(12).font('Helvetica-Bold').text(data.organisationName, 48, 76);
      doc.fillColor('#64748B').fontSize(9).font('Helvetica').text(data.organisationEmail);
      if (data.organisationAddress) {
        doc.text(data.organisationAddress);
      }

      doc
        .fillColor('#14243A')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text(`Period: ${data.periodName}`, 360, 52, { align: 'right', width: 187 });
      doc
        .fillColor('#64748B')
        .fontSize(9)
        .font('Helvetica')
        .text(`Pay Date: ${data.payDate}`, 360, 68, { align: 'right', width: 187 });
      doc.text(`Status: ${data.paymentStatus}`, 360, 82, { align: 'right', width: 187 });

      doc.moveTo(48, 120).lineTo(547, 120).strokeColor('#DCE3EC').lineWidth(1).stroke();

      // Employee details
      doc
        .fillColor('#14243A')
        .fontSize(10)
        .font('Helvetica-Bold')
        .text('Employee Details', 48, 136);
      doc.fillColor('#243244').fontSize(9.5).font('Helvetica');
      doc.text(`Name: ${data.employeeName}`, 48, 154);
      doc.text(`Employee ID: ${data.employeeNumber}`, 48, 169);
      doc.text(`Department: ${data.departmentName ?? 'Unassigned'}`, 300, 154);
      doc.text(`Position: ${data.positionTitle ?? 'Unassigned'}`, 300, 169);
      if (data.paymentReference) {
        doc.text(`Payment Ref: ${data.paymentReference}`, 300, 184);
      }

      doc.moveTo(48, 206).lineTo(547, 206).strokeColor('#DCE3EC').lineWidth(1).stroke();

      // Earnings & Deductions columns
      let y = 224;
      doc.fillColor('#14243A').fontSize(10).font('Helvetica-Bold').text('Earnings', 48, y);
      doc.text('Deductions', 310, y);
      y += 20;

      const maxRows = Math.max(data.earningsBreakdown.length, data.deductionsBreakdown.length);
      doc.fontSize(9).font('Helvetica');

      for (let i = 0; i < maxRows; i++) {
        const earning = data.earningsBreakdown[i];
        const deduction = data.deductionsBreakdown[i];

        if (earning) {
          doc.fillColor('#243244').text(earning.name, 48, y, { width: 165 });
          doc.fillColor('#16845B').text(fmt(earning.amount), 205, y, { align: 'right', width: 85 });
        }
        if (deduction) {
          doc.fillColor('#243244').text(deduction.name, 310, y, { width: 150 });
          doc
            .fillColor('#C24141')
            .text(`-${fmt(deduction.amount)}`, 455, y, { align: 'right', width: 92 });
        }
        y += 18;
      }

      y += 12;
      doc.moveTo(48, y).lineTo(547, y).strokeColor('#DCE3EC').lineWidth(1).stroke();
      y += 14;

      // Totals
      doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#14243A');
      doc.text('Gross Salary', 48, y);
      doc.text(fmt(data.grossSalary), 205, y, { align: 'right', width: 85 });
      doc.text('Total Deductions', 310, y);
      doc.fillColor('#C24141').text(`-${fmt(data.totalDeductions)}`, 455, y, {
        align: 'right',
        width: 92,
      });

      y += 32;
      doc.roundedRect(48, y, 499, 44, 6).fill('#EFF5FF');
      doc
        .fillColor('#14243A')
        .fontSize(12)
        .font('Helvetica-Bold')
        .text('NET PAY', 64, y + 15);
      doc
        .fillColor('#2563EB')
        .fontSize(14)
        .font('Helvetica-Bold')
        .text(fmt(data.netSalary), 300, y + 14, { align: 'right', width: 230 });

      // Footer
      doc
        .fillColor('#64748B')
        .fontSize(8)
        .font('Helvetica')
        .text(
          'This is a computer-generated payslip issued via PayFlow from approved payroll records.',
          48,
          760,
          { align: 'center', width: 499 },
        );

      doc.end();
    });
  }
}
