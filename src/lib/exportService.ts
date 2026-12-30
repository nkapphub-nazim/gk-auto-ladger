import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { CarBazarAccount, GarageProfile, PaymentTransaction, VehicleEntry } from '../types/garage';
import { formatDateDisplay } from './i18n';

const fmtRs = (n: number) => `Rs. ${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export function exportBillPDF(
  entry: VehicleEntry,
  payments: PaymentTransaction[],
  profile: GarageProfile
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const isGst = entry.billType === 'GST';
  const billPrefix = profile.invoicePrefix ? `${profile.invoicePrefix}` : '#';

  // Header band
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text(profile.garageName || 'GK Auto Ledger', 40, 38);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  const garageMeta = [profile.address, profile.phone ? `Ph: ${profile.phone}` : '', profile.gstNumber ? `GSTIN: ${profile.gstNumber}` : '']
    .filter(Boolean)
    .join('  |  ');
  doc.text(garageMeta || profile.email, 40, 58);
  doc.text(isGst ? 'TAX INVOICE (GST)' : 'INVOICE / SERVICE BILL', pageWidth - 40, 42, { align: 'right' });
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(`Bill ${billPrefix}${entry.billNumber}`, pageWidth - 40, 62, { align: 'right' });

  // Customer & Vehicle details
  doc.setTextColor(15, 23, 42);
  let y = 118;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Customer Details', 40, y);
  doc.text('Vehicle Details', 320, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.text(`Name: ${entry.ownerName}`, 40, y);
  doc.text(`Reg No.: ${entry.registrationNumber}`, 320, y);
  y += 15;
  doc.text(
    `Phone: ${entry.contactNumber || '-'}${entry.alternateContactNumber ? ` / ${entry.alternateContactNumber}` : ''}`,
    40,
    y
  );
  doc.text(`Vehicle: ${entry.vehicleCompany ? entry.vehicleCompany + ' ' : ''}${entry.vehicleName}`, 320, y);
  y += 15;
  doc.text(`Address: ${entry.address || '-'}`, 40, y);
  doc.text(`Entry Date: ${formatDateDisplay(entry.entryDate)}  |  KM: ${entry.meterReading || '-'}`, 320, y);
  y += 15;
  doc.text(`Type: ${entry.customerType === 'CarBazar' ? `Dealer Account (${entry.carBazarName})` : 'General Customer'}`, 40, y);
  doc.text(`Status: ${entry.status}${entry.deliveryDate ? ` (Del: ${formatDateDisplay(entry.deliveryDate)})` : ''}`, 320, y);
  if (isGst && (entry.customerGstin || entry.hsnSac)) {
    y += 15;
    doc.text(`Customer GSTIN: ${entry.customerGstin || '-'}`, 40, y);
    doc.text(`HSN/SAC: ${entry.hsnSac || '-'}  |  GST: ${entry.gstRate || 0}%`, 320, y);
  }

  // Line items table
  y += 26;
  const rows =
    entry.lineItems && entry.lineItems.length > 0
      ? entry.lineItems.map((it, idx) => [
          idx + 1,
          it.description,
          ...(isGst ? [it.hsnSac || entry.hsnSac || '-'] : []),
          it.category,
          it.qty,
          fmtRs(it.rate),
          fmtRs(it.amount),
        ])
      : [
          [
            1,
            entry.workDetails || 'Garage Repair & Service',
            ...(isGst ? [entry.hsnSac || '-'] : []),
            'Service',
            1,
            fmtRs(entry.taxableAmount || entry.billAmount),
            fmtRs(entry.taxableAmount || entry.billAmount),
          ],
        ];

  autoTable(doc, {
    startY: y,
    head: [isGst ? ['#', 'Description / Work Details', 'HSN/SAC', 'Category', 'Qty', 'Rate', 'Amount'] : ['#', 'Description / Work Details', 'Category', 'Qty', 'Rate', 'Amount']],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    columnStyles: isGst
      ? {
          0: { cellWidth: 26, halign: 'center' },
          2: { cellWidth: 56 },
          4: { cellWidth: 36, halign: 'right' },
          5: { cellWidth: 72, halign: 'right' },
          6: { cellWidth: 78, halign: 'right' },
        }
      : {
          0: { cellWidth: 28, halign: 'center' },
          3: { cellWidth: 42, halign: 'right' },
          4: { cellWidth: 78, halign: 'right' },
          5: { cellWidth: 85, halign: 'right' },
        },
    margin: { left: 40, right: 40 },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;

  // Totals box
  const halfRate = ((entry.gstRate || 0) / 2).toFixed(1).replace(/\.0$/, '');
  const summaryRows = [
    ['Parts Total', fmtRs(entry.partsTotal)],
    ['Labour Total', fmtRs(entry.labourTotal)],
    ...(entry.otherCharges && entry.otherCharges > 0 ? [['Other Charges', fmtRs(entry.otherCharges)]] : []),
    ...(entry.discount > 0 ? [['Discount', `- ${fmtRs(entry.discount)}`]] : []),
    ...(isGst
      ? [
          ['Taxable Value', fmtRs(entry.taxableAmount || 0)],
          ...(entry.gstMode === 'IGST'
            ? [[`IGST (${entry.gstRate || 0}%)`, fmtRs(entry.igst || 0)]]
            : [
                [`CGST (${halfRate}%)`, fmtRs(entry.cgst || 0)],
                [`SGST (${halfRate}%)`, fmtRs(entry.sgst || 0)],
              ]),
          ['Total GST', fmtRs(entry.totalGst || 0)],
        ]
      : []),
    ['Grand Total', fmtRs(entry.billAmount)],
    ...(() => {
      const advSum = Array.isArray(entry.advancePayments) && entry.advancePayments.length > 0
        ? Math.round(entry.advancePayments.reduce((s, a) => s + (Number(a.amount) || 0), 0) * 100) / 100
        : Number(entry.advanceTotal) || 0;
      const finalPaid = entry.finalPaidAmount !== undefined
        ? Number(entry.finalPaidAmount) || 0
        : Math.max(0, (Number(entry.totalPaid) || 0) - advSum);
      const totalRec = Math.round((advSum + finalPaid) * 100) / 100;
      const excess = Math.max(0, Math.round((totalRec - (Number(entry.billAmount) || 0)) * 100) / 100);
      if (advSum > 0) {
        return [
          ['Less: Advance Received', `- ${fmtRs(advSum)}`],
          ['Balance Before Final', fmtRs(Math.max(0, (Number(entry.billAmount) || 0) - advSum))],
          ['Final / Other Paid', fmtRs(finalPaid)],
          ...(excess > 0 ? [['Advance Credit / Excess', fmtRs(excess)]] : []),
          ['Balance Due', fmtRs(entry.dueAmount)],
        ];
      }
      return [
        ['Total Paid (Jama)', fmtRs(entry.totalPaid)],
        ['Balance Due', fmtRs(entry.dueAmount)],
      ];
    })(),
  ];

  autoTable(doc, {
    startY: finalY,
    body: summaryRows,
    theme: 'plain',
    margin: { left: pageWidth - 260, right: 40 },
    bodyStyles: { fontSize: 10, cellPadding: 4 },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: [51, 65, 85] },
      1: { halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] },
    },
  });

  if (entry.workDetails || entry.remarks) {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text('Work Summary / Remarks:', 40, finalY + 12);
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(`${entry.workDetails || ''} ${entry.remarks || ''}`.trim(), 250);
    doc.text(wrapped, 40, finalY + 26);
  }

  const activePayments = payments.filter((p) => !p.isReversed);
  if (activePayments.length > 0) {
    const payY = Math.max(
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 24,
      finalY + 110
    );
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Payment History', 40, payY);
    autoTable(doc, {
      startY: payY + 8,
      head: [['Date', 'Txn ID', 'Mode', 'Ref / UTR', 'Amount', 'Notes']],
      body: activePayments.map((p) => [
        formatDateDisplay(p.paymentDate),
        p.transactionId,
        p.paymentMode,
        p.referenceNumber || '-',
        fmtRs(p.amount),
        p.notes || '-',
      ]),
      theme: 'striped',
      headStyles: { fillColor: [51, 65, 85], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 40, right: 40 },
    });
  }

  const footerY = doc.internal.pageSize.getHeight() - 42;
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Thank you for trusting ' + (profile.garageName || 'GK Auto Ledger') + '!', 40, footerY);
  doc.text('Authorized Signature', pageWidth - 40, footerY, { align: 'right' });

  doc.save(`GK_Bill_${entry.billNumber}_${entry.registrationNumber}.pdf`);
}

export function exportPaymentReceiptPDF(payment: PaymentTransaction, dueAfter: number, profile: GarageProfile) {
  const doc = new jsPDF({ unit: 'pt', format: 'a5', orientation: 'landscape' });
  const w = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, w, 66, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(profile.garageName || 'GK Auto Ledger', 30, 32);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${profile.address || ''} ${profile.phone ? '| Ph: ' + profile.phone : ''}`.trim(), 30, 48);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('PAYMENT RECEIPT', w - 30, 38, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  autoTable(doc, {
    startY: 88,
    body: [
      ['Receipt / Transaction ID', payment.transactionId, 'Payment Date', formatDateDisplay(payment.paymentDate)],
      ['Received From', payment.ownerName, 'Payment Mode', payment.paymentMode],
      ['Vehicle / Reg No.', payment.registrationNumber || payment.carBazarName || '-', 'Bill Number', payment.billNumber ? `#${payment.billNumber}` : 'Account Payment'],
      ['Amount Received', fmtRs(payment.amount), 'Remaining Due', fmtRs(Math.max(0, dueAfter))],
      ['Ref / UTR No.', payment.referenceNumber || '-', 'Received By', payment.receivedByEmail || '-'],
      ['Notes', payment.notes || '-', 'Status', payment.isReversed ? 'REVERSED' : 'PAID'],
    ],
    theme: 'grid',
    bodyStyles: { fontSize: 10, cellPadding: 8 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 120 },
      2: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 100 },
    },
    margin: { left: 30, right: 30 },
  });

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Generated by ' + (profile.garageName || 'GK Auto Ledger'), 30, doc.internal.pageSize.getHeight() - 28);
  doc.text('Receiver Signature', w - 30, doc.internal.pageSize.getHeight() - 28, { align: 'right' });

  doc.save(`GK_Receipt_${payment.transactionId}.pdf`);
}

export function exportCarBazarStatementPDF(
  account: CarBazarAccount,
  entries: VehicleEntry[],
  payments: PaymentTransaction[],
  openingBalance: number,
  fromDate: string,
  toDate: string,
  profile: GarageProfile
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, w, 78, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.text(profile.garageName || 'GK Auto Ledger', 40, 34);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Dealer Account Statement  |  ${formatDateDisplay(fromDate)} to ${formatDateDisplay(toDate)}`, 40, 54);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(account.name, 40, 106);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Owner: ${account.ownerName || '-'}  |  Phone: ${account.contactNumber || '-'}  |  ${account.address || ''}`, 40, 122);

  const totalBills = entries.reduce((s, e) => s + e.billAmount, 0);
  const totalPayments = payments.filter((p) => !p.isReversed).reduce((s, p) => s + p.amount, 0);
  const closingBalance = openingBalance + totalBills - totalPayments;

  autoTable(doc, {
    startY: 138,
    head: [['Opening Balance', 'Total Bills', 'Total Payments', 'Closing Balance']],
    body: [[fmtRs(openingBalance), fmtRs(totalBills), fmtRs(totalPayments), fmtRs(closingBalance)]],
    theme: 'grid',
    headStyles: { fillColor: [51, 65, 85], fontSize: 9, halign: 'center' },
    bodyStyles: { fontSize: 11, fontStyle: 'bold', halign: 'center' },
    margin: { left: 40, right: 40 },
  });

  // Combined chronological ledger
  const ledgerRows: { date: string; type: string; ref: string; details: string; bill: number; paid: number }[] = [];
  entries.forEach((e) => {
    ledgerRows.push({
      date: e.entryDate,
      type: 'Bill',
      ref: `#${e.billNumber}`,
      details: `${e.registrationNumber} - ${e.vehicleName} (${e.workDetails || 'Service'})`,
      bill: e.billAmount,
      paid: 0,
    });
  });
  payments
    .filter((p) => !p.isReversed)
    .forEach((p) => {
      ledgerRows.push({
        date: p.paymentDate,
        type: 'Payment',
        ref: p.transactionId,
        details: `${p.paymentMode}${p.registrationNumber ? ` - ${p.registrationNumber}` : ''}${p.notes ? ` (${p.notes})` : ''}`,
        bill: 0,
        paid: p.amount,
      });
    });
  ledgerRows.sort((a, b) => a.date.localeCompare(b.date));

  let running = openingBalance;
  const tableBody = ledgerRows.map((r) => {
    running = running + r.bill - r.paid;
    return [
      formatDateDisplay(r.date),
      r.type,
      r.ref,
      r.details,
      r.bill ? fmtRs(r.bill) : '-',
      r.paid ? fmtRs(r.paid) : '-',
      fmtRs(running),
    ];
  });

  const lastY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  autoTable(doc, {
    startY: lastY,
    head: [['Date', 'Type', 'Ref', 'Vehicle / Details', 'Bill', 'Payment', 'Balance']],
    body: tableBody.length ? tableBody : [['-', '-', '-', 'No transactions in range', '-', '-', fmtRs(closingBalance)]],
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    margin: { left: 40, right: 40 },
  });

  doc.save(`DealerAccount_${account.name.replace(/\s+/g, '_')}_${fromDate}_${toDate}.pdf`);
}

export function exportCarBazarStatementExcel(
  account: CarBazarAccount,
  entries: VehicleEntry[],
  payments: PaymentTransaction[],
  openingBalance: number,
  fromDate: string,
  toDate: string
) {
  const wb = XLSX.utils.book_new();
  const totalBills = entries.reduce((s, e) => s + e.billAmount, 0);
  const totalPayments = payments.filter((p) => !p.isReversed).reduce((s, p) => s + p.amount, 0);
  const closingBalance = openingBalance + totalBills - totalPayments;

  const summarySheet = XLSX.utils.json_to_sheet([
    { Metric: 'Dealer Account Name', Value: account.name },
    { Metric: 'Owner', Value: account.ownerName },
    { Metric: 'Phone', Value: account.contactNumber },
    { Metric: 'Period', Value: `${fromDate} to ${toDate}` },
    { Metric: 'Opening Balance', Value: openingBalance },
    { Metric: 'Total Bills', Value: totalBills },
    { Metric: 'Total Payments', Value: totalPayments },
    { Metric: 'Closing Balance', Value: closingBalance },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const billSheet = XLSX.utils.json_to_sheet(
    entries.map((e) => ({
      Date: e.entryDate,
      BillNo: e.billNumber,
      RegNo: e.registrationNumber,
      Vehicle: e.vehicleName,
      Work: e.workDetails,
      BillAmount: e.billAmount,
      Paid: e.totalPaid,
      Due: e.dueAmount,
      Status: e.status,
    }))
  );
  XLSX.utils.book_append_sheet(wb, billSheet, 'Vehicle Bills');

  const paySheet = XLSX.utils.json_to_sheet(
    payments
      .filter((p) => !p.isReversed)
      .map((p) => ({
        Date: p.paymentDate,
        TxnId: p.transactionId,
        Mode: p.paymentMode,
        Amount: p.amount,
        RegNo: p.registrationNumber,
        BillNo: p.billNumber || '',
        Notes: p.notes,
      }))
  );
  XLSX.utils.book_append_sheet(wb, paySheet, 'Payments');

  XLSX.writeFile(wb, `DealerAccount_${account.name.replace(/\s+/g, '_')}_${fromDate}_${toDate}.xlsx`);
}

export function exportGenericReportPDF(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  summaryLine: string,
  profile: GarageProfile
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: headers.length > 6 ? 'landscape' : 'portrait' });
  const w = doc.internal.pageSize.getWidth();
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, w, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(profile.garageName || 'GK Auto Ledger', 36, 30);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`${title}  |  ${subtitle}`, 36, 48);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(summaryLine, 36, 90);

  autoTable(doc, {
    startY: 102,
    head: [headers],
    body: rows,
    theme: 'striped',
    headStyles: { fillColor: [30, 58, 138], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    margin: { left: 32, right: 32 },
  });

  doc.save(`${title.replace(/\s+/g, '_')}.pdf`);
}

export function exportWorkbookExcel(sheets: { name: string; rows: Record<string, unknown>[] }[], filename: string) {
  const wb = XLSX.utils.book_new();
  sheets.forEach((s) => {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ Message: 'No records' }]);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  });
  XLSX.writeFile(wb, filename);
}

export function buildWorkbookBlob(sheets: { name: string; rows: Record<string, unknown>[] }[]): Blob {
  const wb = XLSX.utils.book_new();
  sheets.forEach((s) => {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ Message: 'No records' }]);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  });
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function normalizeIndianPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppBillUrl(entry: VehicleEntry, profile: GarageProfile): string {
  const phone = normalizeIndianPhone(entry.contactNumber);
  const gstLine =
    entry.billType === 'GST' && (entry.totalGst || 0) > 0
      ? `\nTaxable: ₹${Math.round(entry.taxableAmount || 0).toLocaleString('en-IN')}\nGST (${entry.gstRate || 0}%): ₹${Math.round(entry.totalGst || 0).toLocaleString('en-IN')}`
      : '';
  const advSum = Array.isArray(entry.advancePayments) && entry.advancePayments.length > 0
    ? Math.round(entry.advancePayments.reduce((s, a) => s + (Number(a.amount) || 0), 0) * 100) / 100
    : Number(entry.advanceTotal) || 0;
  const finalPaid = entry.finalPaidAmount !== undefined
    ? Number(entry.finalPaidAmount) || 0
    : Math.max(0, (Number(entry.totalPaid) || 0) - advSum);
  const totalRec = advSum > 0 ? Math.round((advSum + finalPaid) * 100) / 100 : Number(entry.totalPaid) || 0;
  const excess = Math.max(0, Math.round((totalRec - (Number(entry.billAmount) || 0)) * 100) / 100);
  const paymentLines =
    advSum > 0
      ? `कुल बिल: ₹${Math.round(entry.billAmount).toLocaleString('en-IN')}\nएडवांस जमा: ₹${Math.round(advSum).toLocaleString('en-IN')}\nफाइनल जमा: ₹${Math.round(finalPaid).toLocaleString('en-IN')}\n${excess > 0 ? `एडवांस क्रेडिट (अतिरिक्त): ₹${Math.round(excess).toLocaleString('en-IN')}\n` : ''}*बकाया राशि: ₹${Math.round(entry.dueAmount).toLocaleString('en-IN')}*`
      : `कुल बिल: ₹${Math.round(entry.billAmount).toLocaleString('en-IN')}\nजमा राशि: ₹${Math.round(entry.totalPaid).toLocaleString('en-IN')}\n*बकाया राशि: ₹${Math.round(entry.dueAmount).toLocaleString('en-IN')}*`;
  const text = `*${profile.garageName || 'GK Auto Ledger'}*\n${profile.phone ? `📞 ${profile.phone}\n` : ''}${entry.billType === 'GST' && profile.gstNumber ? `GSTIN: ${profile.gstNumber}\n` : ''}━━━━━━━━━━━━━━\n*${entry.billType === 'GST' ? 'Tax Invoice' : 'Bill'} ${profile.invoicePrefix || '#'}${entry.billNumber}*\nतारीख: ${formatDateDisplay(entry.entryDate)}\nगाड़ी: ${entry.registrationNumber} (${entry.vehicleName})\nकाम: ${entry.workDetails || '-'}${gstLine}\n\n${paymentLines}\n\nधन्यवाद! 🙏`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppReminderUrl(
  name: string,
  phone: string,
  dueAmount: number,
  details: string,
  profile: GarageProfile
): string {
  const p = normalizeIndianPhone(phone);
  const text = `नमस्ते *${name}* जी,\n\n*${profile.garageName || 'GK Auto Ledger'}* की तरफ से विनम्र स्मरण:\n${details}\n\n*कुल बकाया राशि: ₹${Math.round(dueAmount).toLocaleString('en-IN')}*\n\nकृपया सुविधा अनुसार भुगतान करें। किसी भी जानकारी के लिए संपर्क करें${profile.phone ? `: ${profile.phone}` : ''}।\nधन्यवाद! 🙏`;
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppReceiptUrl(
  payment: PaymentTransaction,
  dueAfter: number,
  profile: GarageProfile
): string {
  const p = normalizeIndianPhone(payment.contactNumber);
  const refLine = payment.referenceNumber ? `\nRef / UTR: ${payment.referenceNumber}` : '';
  const text = `*${profile.garageName || 'GK Auto Ledger'}* — *भुगतान रसीद*\n━━━━━━━━━━━━━━\nरसीद ID: ${payment.transactionId}\nतारीख: ${formatDateDisplay(payment.paymentDate)}\nनाम: ${payment.ownerName}\n${payment.registrationNumber ? `गाड़ी: ${payment.registrationNumber}\n` : ''}${payment.billNumber ? `बिल #: ${payment.billNumber}\n` : ''}माध्यम: ${payment.paymentMode}${refLine}\n*जमा राशि: ₹${Math.round(payment.amount).toLocaleString('en-IN')}*\nशेष बकाया: ₹${Math.round(Math.max(0, dueAfter)).toLocaleString('en-IN')}\n\nभुगतान प्राप्त हुआ, धन्यवाद! 🙏`;
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}
