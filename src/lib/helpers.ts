import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  CalendarSystem,
  formatDisplayDate,
  formatDisplayDateTime,
} from './ethiopianCalendar';
import {
  Branch,
  BusinessSettings,
  ClothingType,
  Customer,
  ExpenseRecord,
  LaundryOrder,
  LaundryService,
  OrderLineItem,
  OrderStatus,
  PaymentRecord,
  StaffMember,
} from '../types';

let activeCalendarSystem: CalendarSystem = 'gregorian';

export function setGlobalCalendarSystem(system: CalendarSystem): void {
  activeCalendarSystem = system;
}

export function getGlobalCalendarSystem(): CalendarSystem {
  return activeCalendarSystem;
}

export function formatMoney(amount: number, currencyCode = 'ETB'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currencyCode}`;
}

export function formatMoneyShort(amount: number, currencyCode = 'ETB'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('en-US', {
    maximumFractionDigits: 0,
  })} ${currencyCode}`;
}

export function isOrderPaidStatus(status: string): boolean {
  return status === 'Approved / Paid' || status === 'Paid';
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('251') && digits.length === 12) {
    return digits;
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return `251${digits.slice(1)}`;
  }
  return digits;
}

export function generateId(prefix: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export function toIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addHoursIso(hours: number, from: Date = new Date()): string {
  const target = new Date(from.getTime() + hours * 3600 * 1000);
  return target.toISOString().slice(0, 16);
}

export function formatDateTime(
  isoOrStr?: string | null,
  calendar: CalendarSystem = activeCalendarSystem
): string {
  return formatDisplayDateTime(isoOrStr, calendar);
}

export function formatDateOnly(
  isoOrStr?: string | null,
  calendar: CalendarSystem = activeCalendarSystem,
  includeDual = false
): string {
  return formatDisplayDate(isoOrStr, calendar, { includeDual });
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Authoritative Order Price Calculation from Firebase catalog documents.
 * Formula:
 *   Unit Price = Base Price × Service Multiplier
 *   Item Total = Quantity × Unit Price
 *   Subtotal   = Sum of All Item Totals
 *   Additional = Service Flat Surcharge + Extra Charges
 *   Grand Total = max(0, Subtotal + Additional - Discount)
 */
export function calculateOrderPricing(params: {
  selectedItems: { clothingTypeId: string; quantity: number }[];
  clothingTypes: ClothingType[];
  service: LaundryService | undefined;
  extraCharges: number;
  discount: number;
}) {
  const multiplier = params.service?.priceMultiplier ?? 1;
  const serviceSurcharge = params.service?.flatSurcharge ?? 0;

  const items: OrderLineItem[] = [];
  for (const entry of params.selectedItems) {
    if (entry.quantity <= 0) continue;
    const ct = params.clothingTypes.find((c) => c.typeId === entry.clothingTypeId);
    if (!ct) continue;
    const unitPrice = round2(ct.basePrice * multiplier);
    const lineTotal = round2(unitPrice * entry.quantity);
    items.push({
      clothingTypeId: ct.typeId,
      clothingTypeName: ct.name,
      quantity: Math.floor(entry.quantity),
      baseUnitPrice: ct.basePrice,
      unitPrice,
      lineTotal,
    });
  }

  const subtotal = round2(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const additionalCharges = round2(Math.max(0, serviceSurcharge + Math.max(0, params.extraCharges)));
  const rawTotal = round2(subtotal + additionalCharges);
  const discount = round2(Math.min(rawTotal, Math.max(0, params.discount)));
  const grandTotal = round2(Math.max(0, rawTotal - discount));

  return {
    items,
    subtotal,
    serviceMultiplier: multiplier,
    serviceSurcharge,
    additionalCharges,
    discount,
    grandTotal,
  };
}

export function getStatusColorClasses(status: OrderStatus | string): string {
  switch (status) {
    case 'Order Received':
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700';
    case 'Payment Pending':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'Payment Verified':
    case 'Clothes Inspected':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
    case 'Washing':
    case 'Washing in Progress':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
    case 'Drying':
    case 'Drying in Progress':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800';
    case 'Finished':
    case 'Ironing in Progress':
    case 'Quality Checking':
      return 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800';
    case 'Ready for Pickup':
    case 'Ready for Collection':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'Collected':
    case 'Delivered / Collected':
      return 'bg-green-100 text-green-800 border-green-300 dark:bg-green-950/80 dark:text-green-300 dark:border-green-800';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function getPaymentBadgeClasses(status: string): string {
  switch (status) {
    case 'Approved / Paid':
    case 'Paid':
    case 'Approved':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'Payment Submitted':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
    case 'Under Verification':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800';
    case 'Partially Paid':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'Refunded':
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    case 'Rejected':
    default:
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
  }
}

function getBranchLabel(branchId: string, branches: Branch[]): string {
  return branches.find((b) => b.branchId === branchId)?.name || branchId;
}

export function exportOrdersToExcel(
  orders: LaundryOrder[],
  filename = 'noh-laundry-orders.xlsx',
  branches: Branch[] = [],
  calendar: CalendarSystem = activeCalendarSystem
) {
  const rows = orders.map((o) => ({
    'Order ID': o.orderId,
    'Tracking #': o.trackingNumber,
    'Receipt #': o.receiptNumber,
    Branch: getBranchLabel(o.branchId, branches),
    Customer: o.customerName,
    Phone: o.customerPhone,
    Service: o.serviceName,
    Items: o.items.map((i) => `${i.quantity}x ${i.clothingTypeName}`).join(', '),
    Subtotal: o.subtotal,
    'Additional Charges': o.additionalCharges,
    Discount: o.discount,
    'Grand Total': o.grandTotal,
    'Amount Paid': o.amountPaid,
    'Remaining Balance': o.remainingBalance,
    'Payment Status': o.paymentStatus,
    'Order Status': o.status,
    'Assigned Employee': o.assignedStaffName || 'Unassigned',
    Currency: o.currencyCode,
    'Registered (Selected Cal)': formatDisplayDateTime(o.registrationDate, calendar),
    'Registered (Gregorian)': formatDisplayDate(o.registrationDate, 'gregorian'),
    'Registered (Ethiopian)': formatDisplayDate(o.registrationDate, 'ethiopian'),
    'Expected Delivery': formatDisplayDateTime(o.expectedDeliveryDate, calendar),
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Orders');
  XLSX.writeFile(wb, filename);
}

export function exportOrdersToPDF(
  orders: LaundryOrder[],
  settings: BusinessSettings | null,
  title = 'Laundry Orders Report',
  branches: Branch[] = [],
  calendar: CalendarSystem = activeCalendarSystem
) {
  const doc = new jsPDF({ orientation: 'landscape' });
  const businessName = settings?.businessName || 'Noh Laundry';
  const genLabel = formatDisplayDate(new Date(), calendar, { includeDual: true });
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`${businessName} — ${title}`, 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Calendar: ${calendar === 'ethiopian' ? 'Ethiopian' : 'Gregorian'} · Generated: ${genLabel} · Total Orders: ${orders.length}`,
    14,
    22
  );

  autoTable(doc, {
    startY: 28,
    head: [
      ['Order #', 'Date', 'Branch', 'Customer', 'Service', 'Status', 'Payment', 'Total', 'Balance'],
    ],
    body: orders.map((o) => [
      o.trackingNumber,
      formatDisplayDate(o.registrationDate, calendar),
      getBranchLabel(o.branchId, branches),
      `${o.customerName}\n${o.customerPhone}`,
      o.serviceName,
      o.status,
      o.paymentStatus,
      formatMoney(o.grandTotal, o.currencyCode),
      formatMoney(o.remainingBalance, o.currencyCode),
    ]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [37, 99, 235] },
  });

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}

export function exportReceiptToPDF(order: LaundryOrder, settings: BusinessSettings | null, branchName?: string) {
  const doc = new jsPDF({ format: 'a4' });
  const businessName = settings?.businessName || 'Noh Laundry';
  const currency = order.currencyCode || settings?.currencyCode || 'ETB';

  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 210, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(businessName, 14, 13);
  doc.setFontSize(9);
  doc.text(
    `${branchName ? `Branch: ${branchName}  |  ` : ''}${settings?.address || ''}  |  ${settings?.phone || ''}`,
    14,
    21
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(13);
  doc.text('LAUNDRY RECEIPT & INVOICE', 14, 40);

  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Receipt #: ${order.receiptNumber}`, 14, 48);
  doc.text(`Order ID: ${order.orderId}`, 14, 54);
  doc.text(`Tracking #: ${order.trackingNumber}`, 14, 60);
  doc.text(`Registered: ${formatDateTime(order.registrationDate)}`, 14, 66);

  doc.text(`Customer: ${order.customerName}`, 115, 48);
  doc.text(`Phone: ${order.customerPhone}`, 115, 54);
  doc.text(`Service: ${order.serviceName}`, 115, 60);
  doc.text(`Expected Delivery: ${formatDateTime(order.expectedDeliveryDate)}`, 115, 66);

  autoTable(doc, {
    startY: 74,
    head: [['Clothing Category', 'Qty', 'Unit Price', 'Line Total']],
    body: order.items.map((item) => [
      item.clothingTypeName,
      String(item.quantity),
      formatMoney(item.unitPrice, currency),
      formatMoney(item.lineTotal, currency),
    ]),
    styles: { fontSize: 9.5, cellPadding: 3 },
    headStyles: { fillColor: [30, 58, 138] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 130;
  let y = finalY + 10;

  const summaryRows: [string, string][] = [
    ['Subtotal', formatMoney(order.subtotal, currency)],
    ['Additional Charges', formatMoney(order.additionalCharges, currency)],
    ['Discount', `- ${formatMoney(order.discount, currency)}`],
    ['Grand Total', formatMoney(order.grandTotal, currency)],
    ['Amount Paid', formatMoney(order.amountPaid, currency)],
    ['Remaining Balance', formatMoney(order.remainingBalance, currency)],
    ['Payment Status', order.paymentStatus],
  ];

  doc.setFontSize(10);
  for (const [label, value] of summaryRows) {
    const bold = label === 'Grand Total' || label === 'Remaining Balance';
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    doc.text(label, 120, y);
    doc.text(value, 195, y, { align: 'right' });
    y += 6.5;
  }

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  if (order.specialInstructions) {
    doc.text(`Special Instructions: ${order.specialInstructions}`, 14, y);
    y += 6;
  }
  doc.text(`Assigned Employee: ${order.assignedStaffName || order.createdByName}`, 14, y);
  doc.text(`Order Status: ${order.status}`, 14, y + 6);
  doc.text('Thank you for choosing Noh Laundry!', 14, y + 16);

  doc.save(`noh-laundry-receipt-${order.receiptNumber}.pdf`);
}

export function exportFinancialReportToExcel(params: {
  periodLabel: string;
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  currencyCode: string;
}) {
  const wb = XLSX.utils.book_new();
  const totalRevenue = params.payments
    .filter((p) => p.type === 'payment')
    .reduce((s, p) => s + p.amount, 0);
  const totalRefunds = params.payments
    .filter((p) => p.type === 'refund')
    .reduce((s, p) => s + p.amount, 0);
  const totalExpenses = params.expenses.reduce((s, e) => s + e.amount, 0);
  const netRevenue = totalRevenue - totalRefunds;
  const netProfit = netRevenue - totalExpenses;

  const summarySheet = XLSX.utils.json_to_sheet([
    { Metric: 'Report Period', Value: params.periodLabel },
    { Metric: 'Gross Collections', Value: `${totalRevenue.toFixed(2)} ${params.currencyCode}` },
    { Metric: 'Refunds Issued', Value: `${totalRefunds.toFixed(2)} ${params.currencyCode}` },
    { Metric: 'Net Revenue', Value: `${netRevenue.toFixed(2)} ${params.currencyCode}` },
    { Metric: 'Operating Expenses', Value: `${totalExpenses.toFixed(2)} ${params.currencyCode}` },
    { Metric: 'Net Profit / Loss', Value: `${netProfit.toFixed(2)} ${params.currencyCode}` },
  ]);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const paymentRows = params.payments.map((p) => ({
    'Payment ID': p.paymentId,
    Date: formatDisplayDate(p.paymentDate, activeCalendarSystem),
    'Gregorian Date': p.paymentDate,
    'Ethiopian Date': formatDisplayDate(p.paymentDate, 'ethiopian'),
    'Order ID': p.orderId,
    Customer: p.customerName,
    Type: p.type,
    Method: p.method,
    Amount: p.amount,
    Currency: p.currencyCode,
    Reference: p.referenceNumber || '',
    'Recorded By': p.recordedByName,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(paymentRows), 'Payments');

  const expenseRows = params.expenses.map((e) => ({
    'Expense ID': e.expenseId,
    Date: formatDisplayDate(e.expenseDate, activeCalendarSystem),
    'Gregorian Date': e.expenseDate,
    'Ethiopian Date': formatDisplayDate(e.expenseDate, 'ethiopian'),
    Category: e.category,
    Description: e.description,
    Vendor: e.vendor || '',
    Method: e.paymentMethod,
    Amount: e.amount,
    Currency: e.currencyCode,
    'Recorded By': e.recordedByName,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(expenseRows), 'Expenses');

  XLSX.writeFile(wb, `noh-laundry-financial-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.xlsx`);
}

export function exportFinancialReportToPDF(params: {
  periodLabel: string;
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  settings: BusinessSettings | null;
}) {
  const doc = new jsPDF();
  const currency = params.settings?.currencyCode || 'ETB';
  const businessName = params.settings?.businessName || 'Noh Laundry';
  const genLabel = formatDisplayDate(new Date(), activeCalendarSystem, { includeDual: true });

  const totalRevenue = params.payments
    .filter((p) => p.type === 'payment')
    .reduce((s, p) => s + p.amount, 0);
  const totalRefunds = params.payments
    .filter((p) => p.type === 'refund')
    .reduce((s, p) => s + p.amount, 0);
  const totalExpenses = params.expenses.reduce((s, e) => s + e.amount, 0);
  const netProfit = totalRevenue - totalRefunds - totalExpenses;

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(`${businessName} — Revenue & Financial Report`, 14, 16);
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Period: ${params.periodLabel} · Generated: ${genLabel}`, 14, 23);

  autoTable(doc, {
    startY: 29,
    head: [['Financial Metric', 'Amount']],
    body: [
      ['Gross Collections', formatMoney(totalRevenue, currency)],
      ['Refunds Issued', formatMoney(totalRefunds, currency)],
      ['Net Revenue', formatMoney(totalRevenue - totalRefunds, currency)],
      ['Total Operating Expenses', formatMoney(totalExpenses, currency)],
      ['Net Profit / Loss', formatMoney(netProfit, currency)],
    ],
    styles: { fontSize: 9.5 },
    headStyles: { fillColor: [37, 99, 235] },
  });

  const y1 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 80;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Payment Transactions (${params.payments.length})`, 14, y1 + 10);

  autoTable(doc, {
    startY: y1 + 14,
    head: [['Date', 'Order ID', 'Customer', 'Type', 'Method', 'Amount']],
    body: params.payments.slice(0, 60).map((p) => [
      formatDisplayDate(p.paymentDate, activeCalendarSystem),
      p.orderId,
      p.customerName,
      p.type,
      p.method,
      formatMoney(p.amount, p.currencyCode),
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [30, 64, 175] },
  });

  const y2 = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 150;
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Operating Expenses (${params.expenses.length})`, 14, y2 + 10);

  autoTable(doc, {
    startY: y2 + 14,
    head: [['Date', 'Category', 'Description', 'Method', 'Amount']],
    body: params.expenses.slice(0, 60).map((e) => [
      formatDisplayDate(e.expenseDate, activeCalendarSystem),
      e.category,
      e.description,
      e.paymentMethod,
      formatMoney(e.amount, e.currencyCode),
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [71, 85, 105] },
  });

  doc.save(`noh-laundry-financial-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}

// =========================================================================
// ADDITIONAL NOH LAUNDRY DOWNLOADABLE REPORTS (EXCEL & PDF)
// =========================================================================

function exportGenericTable(params: {
  format: 'pdf' | 'excel';
  title: string;
  subtitle: string;
  sheetName: string;
  filenameBase: string;
  headers: string[];
  rows: (string | number)[][];
  businessName: string;
}) {
  if (params.format === 'excel') {
    const jsonRows = params.rows.map((r) => {
      const obj: Record<string, string | number> = {};
      params.headers.forEach((h, idx) => {
        obj[h] = r[idx] ?? '';
      });
      return obj;
    });
    const ws = XLSX.utils.json_to_sheet(jsonRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, params.sheetName.slice(0, 31));
    XLSX.writeFile(wb, `${params.filenameBase}.xlsx`);
    return;
  }

  const doc = new jsPDF({ orientation: params.headers.length > 6 ? 'landscape' : 'portrait' });
  const genLabel = formatDisplayDate(new Date(), activeCalendarSystem, { includeDual: true });
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(`${params.businessName} — ${params.title}`, 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`${params.subtitle} · Generated: ${genLabel}`, 14, 22);

  autoTable(doc, {
    startY: 28,
    head: [params.headers],
    body: params.rows.map((r) => r.map((cell) => String(cell ?? ''))),
    styles: { fontSize: 8.2, cellPadding: 2.5 },
    headStyles: { fillColor: [37, 99, 235] },
  });

  doc.save(`${params.filenameBase}.pdf`);
}

export function exportCustomersReport(params: {
  format: 'pdf' | 'excel';
  customers: Customer[];
  branches: Branch[];
  settings: BusinessSettings | null;
  periodLabel: string;
}) {
  const currency = params.settings?.currencyCode || 'ETB';
  exportGenericTable({
    format: params.format,
    title: 'Customers Report',
    subtitle: `${params.periodLabel} · Total Customers: ${params.customers.length}`,
    sheetName: 'Customers',
    filenameBase: `noh-laundry-customers-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    businessName: params.settings?.businessName || 'Noh Laundry',
    headers: ['Customer ID', 'Full Name', 'Phone', 'Branch', 'Registered', 'Status', 'Orders', 'Total Spent'],
    rows: params.customers.map((c) => [
      c.customerId,
      c.fullName,
      c.phone,
      getBranchLabel(c.branchId, params.branches),
      c.createdAt?.toDate ? formatDisplayDate(c.createdAt.toDate(), activeCalendarSystem) : '—',
      c.status || 'active',
      c.totalOrders,
      formatMoney(c.totalSpent, currency),
    ]),
  });
}

export function exportBranchPerformanceReport(params: {
  format: 'pdf' | 'excel';
  branches: Branch[];
  customers: Customer[];
  staffList: StaffMember[];
  orders: LaundryOrder[];
  payments: PaymentRecord[];
  settings: BusinessSettings | null;
  periodLabel: string;
}) {
  const currency = params.settings?.currencyCode || 'ETB';
  exportGenericTable({
    format: params.format,
    title: 'Branch Performance Report',
    subtitle: `${params.periodLabel} · Branches: ${params.branches.length}`,
    sheetName: 'Branch Performance',
    filenameBase: `noh-laundry-branch-performance-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    businessName: params.settings?.businessName || 'Noh Laundry',
    headers: ['Branch', 'Code', 'Manager', 'Status', 'Customers', 'Employees', 'Orders', 'Revenue', 'Pending Balance'],
    rows: params.branches.map((b) => {
      const bOrders = params.orders.filter((o) => o.branchId === b.branchId);
      const bCustomers = params.customers.filter((c) => c.branchId === b.branchId);
      const bStaff = params.staffList.filter((s) => s.branchId === b.branchId);
      const revenue = params.payments
        .filter((p) => p.branchId === b.branchId && p.type === 'payment')
        .reduce((s, p) => s + p.amount, 0);
      const pending = bOrders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((s, o) => s + o.remainingBalance, 0);
      return [
        b.name,
        b.code,
        b.managerName || '—',
        b.isActive ? 'Active' : 'Inactive',
        bCustomers.length,
        bStaff.length,
        bOrders.length,
        formatMoney(revenue, currency),
        formatMoney(pending, currency),
      ];
    }),
  });
}

export function exportPaymentsOnlyReport(params: {
  format: 'pdf' | 'excel';
  payments: PaymentRecord[];
  branches: Branch[];
  settings: BusinessSettings | null;
  periodLabel: string;
}) {
  exportGenericTable({
    format: params.format,
    title: 'Payments Ledger Report',
    subtitle: `${params.periodLabel} · Records: ${params.payments.length}`,
    sheetName: 'Payments',
    filenameBase: `noh-laundry-payments-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    businessName: params.settings?.businessName || 'Noh Laundry',
    headers: ['Date', 'Payment ID', 'Branch', 'Order ID', 'Customer', 'Type', 'Method', 'Reference', 'Amount'],
    rows: params.payments.map((p) => [
      formatDisplayDate(p.paymentDate, activeCalendarSystem),
      p.paymentId,
      getBranchLabel(p.branchId, params.branches),
      p.orderId,
      p.customerName,
      p.type,
      p.method,
      p.referenceNumber || '—',
      formatMoney(p.amount, p.currencyCode),
    ]),
  });
}

export function exportOutstandingPaymentsReport(params: {
  format: 'pdf' | 'excel';
  orders: LaundryOrder[];
  branches: Branch[];
  settings: BusinessSettings | null;
  periodLabel: string;
}) {
  const unpaid = params.orders.filter((o) => o.remainingBalance > 0 && o.status !== 'Cancelled');
  exportGenericTable({
    format: params.format,
    title: 'Outstanding Payments Report',
    subtitle: `${params.periodLabel} · Unpaid / Partial Orders: ${unpaid.length}`,
    sheetName: 'Outstanding',
    filenameBase: `noh-laundry-outstanding-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    businessName: params.settings?.businessName || 'Noh Laundry',
    headers: ['Tracking #', 'Branch', 'Customer', 'Phone', 'Order Status', 'Payment Status', 'Grand Total', 'Paid', 'Balance Due'],
    rows: unpaid.map((o) => [
      o.trackingNumber,
      getBranchLabel(o.branchId, params.branches),
      o.customerName,
      o.customerPhone,
      o.status,
      o.paymentStatus,
      formatMoney(o.grandTotal, o.currencyCode),
      formatMoney(o.amountPaid, o.currencyCode),
      formatMoney(o.remainingBalance, o.currencyCode),
    ]),
  });
}

export function exportEmployeePerformanceReport(params: {
  format: 'pdf' | 'excel';
  staffList: StaffMember[];
  orders: LaundryOrder[];
  branches: Branch[];
  settings: BusinessSettings | null;
  periodLabel: string;
}) {
  const currency = params.settings?.currencyCode || 'ETB';
  exportGenericTable({
    format: params.format,
    title: 'Employee Performance Report',
    subtitle: `${params.periodLabel} · Personnel: ${params.staffList.length}`,
    sheetName: 'Employee Performance',
    filenameBase: `noh-laundry-employees-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    businessName: params.settings?.businessName || 'Noh Laundry',
    headers: ['Employee', 'Role', 'Branch', 'Status', 'Assigned Orders', 'Completed / Ready', 'Order Value Handled'],
    rows: params.staffList.map((s) => {
      const assigned = params.orders.filter(
        (o) =>
          (s.uid && o.assignedStaffUid === s.uid) ||
          o.assignedStaffName?.toLowerCase() === s.fullName.toLowerCase()
      );
      const completed = assigned.filter((o) =>
        ['Finished', 'Ready for Pickup', 'Collected'].includes(o.status)
      );
      const value = assigned.reduce((sum, o) => sum + o.grandTotal, 0);
      return [
        s.fullName,
        s.role,
        getBranchLabel(s.branchId, params.branches),
        s.status,
        assigned.length,
        completed.length,
        formatMoney(value, currency),
      ];
    }),
  });
}

export function exportClothingCategorySalesReport(params: {
  format: 'pdf' | 'excel';
  orders: LaundryOrder[];
  settings: BusinessSettings | null;
  periodLabel: string;
}) {
  const currency = params.settings?.currencyCode || 'ETB';
  const map = new Map<string, { name: string; quantity: number; revenue: number; orderCount: number }>();

  for (const o of params.orders) {
    if (o.status === 'Cancelled') continue;
    const seen = new Set<string>();
    for (const item of o.items) {
      const entry = map.get(item.clothingTypeName) || {
        name: item.clothingTypeName,
        quantity: 0,
        revenue: 0,
        orderCount: 0,
      };
      entry.quantity += item.quantity;
      entry.revenue = round2(entry.revenue + item.lineTotal);
      if (!seen.has(item.clothingTypeName)) {
        entry.orderCount += 1;
        seen.add(item.clothingTypeName);
      }
      map.set(item.clothingTypeName, entry);
    }
  }

  const sorted = Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);

  exportGenericTable({
    format: params.format,
    title: 'Clothing Category Sales Report',
    subtitle: `${params.periodLabel} · Categories Sold: ${sorted.length}`,
    sheetName: 'Category Sales',
    filenameBase: `noh-laundry-clothing-sales-${params.periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    businessName: params.settings?.businessName || 'Noh Laundry',
    headers: ['Clothing Category', 'Total Garments', 'Orders Containing', 'Gross Item Sales'],
    rows: sorted.map((row) => [
      row.name,
      row.quantity,
      row.orderCount,
      formatMoney(row.revenue, currency),
    ]),
  });
}
