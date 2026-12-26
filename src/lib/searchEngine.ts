/**
 * Shared Operational Search & Analytics Engine for Noh Laundry
 *
 * Used identically on:
 *   1. Frontend Global Search Bar & Advanced Search Module (instant zero-latency filtering)
 *   2. Backend Express AI Assistant Tool Handlers (validated read-only operational queries)
 *
 * Supports dual Gregorian & Ethiopian date filtering, normalized Ethiopian phone search,
 * multi-filter combinations, delayed/uncollected order detection, and branch/employee analytics.
 */

import {
  getDatePresetRange,
  getEthiopianMonthGregorianRange,
  parseEthiopianMonthName,
} from './ethiopianCalendar.ts';
import type { CalendarSystem } from './ethiopianCalendar.ts';
import type {
  AiBranchMetricRow,
  AiCustomerResultRow,
  AiEmployeeMetricRow,
  AiOrderResultRow,
  AiReceiptResultRow,
  Branch,
  Customer,
  LaundryOrder,
  PaymentReceiptSubmission,
  PaymentRecord,
  StaffMember,
} from '../types/index.ts';

export interface OperationalDataset {
  branches: Branch[];
  customers: Customer[];
  orders: LaundryOrder[];
  payments: PaymentRecord[];
  paymentReceipts: PaymentReceiptSubmission[];
  staffList: StaffMember[];
}

export interface CustomerSearchFilters {
  query?: string;
  branchIdOrName?: string;
  datePreset?: 'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year' | 'custom';
  startDate?: string;
  endDate?: string;
  ethiopianMonth?: string | number;
  ethiopianYear?: number;
  calendar?: CalendarSystem;
  minActiveOrders?: number;
  status?: 'all' | 'active' | 'suspended';
  limit?: number;
}

export interface OrderSearchFilters {
  query?: string;
  customerId?: string;
  branchIdOrName?: string;
  employeeQuery?: string;
  orderStatus?: string;
  paymentStatus?: string;
  dateField?: 'registration' | 'collection';
  datePreset?: 'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year' | 'custom';
  startDate?: string;
  endDate?: string;
  ethiopianMonth?: string | number;
  ethiopianYear?: number;
  calendar?: CalendarSystem;
  onlyDelayed?: boolean;
  onlyUncollected?: boolean;
  latestPerBranch?: boolean;
  orderIdsSubset?: string[];
  limit?: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function normalizeSearchPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('251') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return `251${digits.slice(1)}`;
  return digits;
}

export function phoneMatches(recordPhone: string | undefined, query: string): boolean {
  if (!recordPhone) return false;
  const qRaw = query.trim().toLowerCase();
  if (recordPhone.toLowerCase().includes(qRaw)) return true;
  const qDigits = query.replace(/\D/g, '');
  if (qDigits.length < 3) return false;
  const rDigits = recordPhone.replace(/\D/g, '');
  if (rDigits.includes(qDigits)) return true;
  const rNorm = normalizeSearchPhone(recordPhone);
  const qNorm = normalizeSearchPhone(query);
  return rNorm.includes(qNorm) || (qNorm.length >= 9 && rNorm.endsWith(qNorm.slice(-9)));
}

export function extractIsoDate(val?: string | { toDate?: () => Date } | null): string {
  if (!val) return '';
  if (typeof val === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(val.trim());
    if (m) return m[1];
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
    return '';
  }
  if (typeof val === 'object' && typeof val.toDate === 'function') {
    return val.toDate().toISOString().slice(0, 10);
  }
  return '';
}

export function resolveBranchId(branchIdOrName: string | undefined, branches: Branch[]): string | null {
  if (!branchIdOrName || branchIdOrName === 'all') return null;
  const q = branchIdOrName.trim().toLowerCase();
  const exact = branches.find(
    (b) => b.branchId.toLowerCase() === q || b.code.toLowerCase() === q || b.name.toLowerCase() === q
  );
  if (exact) return exact.branchId;
  const partial = branches.find(
    (b) => b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q) || b.address.toLowerCase().includes(q)
  );
  return partial ? partial.branchId : branchIdOrName;
}

export function resolveDateWindow(params: {
  datePreset?: string;
  startDate?: string;
  endDate?: string;
  ethiopianMonth?: string | number;
  ethiopianYear?: number;
  calendar?: CalendarSystem;
  now?: Date;
}): { startIso: string; endIso: string; label: string } | null {
  const calendar = params.calendar || 'gregorian';
  const now = params.now || new Date();

  if (params.ethiopianMonth && params.ethiopianYear) {
    const m = parseEthiopianMonthName(params.ethiopianMonth);
    if (m && params.ethiopianYear >= 1900 && params.ethiopianYear <= 2200) {
      return getEthiopianMonthGregorianRange(params.ethiopianYear, m);
    }
  }

  if (params.startDate || params.endDate) {
    const startIso = params.startDate ? extractIsoDate(params.startDate) : '1900-01-01';
    const endIso = params.endDate ? extractIsoDate(params.endDate) : '2999-12-31';
    return { startIso, endIso, label: `${startIso} to ${endIso}` };
  }

  if (
    params.datePreset &&
    params.datePreset !== 'all' &&
    ['today', 'yesterday', 'this_week', 'this_month', 'this_year'].includes(params.datePreset)
  ) {
    return getDatePresetRange(
      params.datePreset as 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year',
      calendar,
      now
    );
  }

  return null;
}

export function isOrderActive(order: LaundryOrder): boolean {
  return !['Collected', 'Delivered / Collected', 'Cancelled'].includes(order.status);
}

export function isOrderDelayed(order: LaundryOrder, now: Date = new Date()): boolean {
  if (!isOrderActive(order)) return false;
  if (!order.expectedDeliveryDate) return false;
  const exp = new Date(order.expectedDeliveryDate);
  if (Number.isNaN(exp.getTime())) return false;
  return exp.getTime() < now.getTime();
}

export function isOrderPaid(status: string): boolean {
  return status === 'Approved / Paid' || status === 'Paid';
}

export function matchesOrderStatusFilter(orderStatus: string, filter?: string): boolean {
  if (!filter || filter === 'all') return true;
  const f = filter.trim().toLowerCase();
  const s = orderStatus.trim().toLowerCase();
  if (s === f) return true;
  if (f === 'pending') {
    return ['order received', 'payment pending', 'payment verified'].includes(s);
  }
  if (f === 'washing') {
    return s === 'washing' || s === 'washing in progress';
  }
  if (f === 'drying') {
    return s === 'drying' || s === 'drying in progress';
  }
  if (f === 'finished') {
    return s === 'finished' || s === 'ironing in progress' || s === 'quality checking';
  }
  if (f === 'ready' || f === 'ready for pickup' || f === 'ready for collection') {
    return s === 'ready for pickup' || s === 'ready for collection';
  }
  if (f === 'collected' || f === 'completed' || f === 'delivered') {
    return s === 'collected' || s === 'delivered / collected';
  }
  return s.includes(f);
}

export function matchesPaymentStatusFilter(order: LaundryOrder, filter?: string): boolean {
  if (!filter || filter === 'all') return true;
  const f = filter.trim().toLowerCase();
  const ps = order.paymentStatus.trim().toLowerCase();
  if (ps === f) return true;
  if (f === 'unpaid' || f === 'unpaid_balance' || f === 'outstanding') {
    return order.remainingBalance > 0 && order.status !== 'Cancelled';
  }
  if (f === 'paid' || f === 'approved') {
    return isOrderPaid(order.paymentStatus);
  }
  if (f === 'awaiting_approval' || f === 'submitted' || f === 'verification') {
    return ps === 'payment submitted' || ps === 'under verification';
  }
  if (f === 'partial' || f === 'partially paid') {
    return ps === 'partially paid';
  }
  return ps.includes(f);
}

export function searchCustomersDataset(
  dataset: OperationalDataset,
  filters: CustomerSearchFilters
): { totalMatched: number; items: AiCustomerResultRow[]; dateRangeLabel?: string } {
  const branchMap = new Map(dataset.branches.map((b) => [b.branchId, b.name]));
  const targetBranchId = resolveBranchId(filters.branchIdOrName, dataset.branches);
  const dateWindow = resolveDateWindow({
    datePreset: filters.datePreset,
    startDate: filters.startDate,
    endDate: filters.endDate,
    ethiopianMonth: filters.ethiopianMonth,
    ethiopianYear: filters.ethiopianYear,
    calendar: filters.calendar,
  });

  // Pre-compute per-customer order metrics efficiently in O(N)
  const orderStats = new Map<
    string,
    { totalOrders: number; activeOrdersCount: number; outstandingBalance: number; totalSpent: number }
  >();
  for (const o of dataset.orders) {
    const stat = orderStats.get(o.customerId) || {
      totalOrders: 0,
      activeOrdersCount: 0,
      outstandingBalance: 0,
      totalSpent: 0,
    };
    stat.totalOrders += 1;
    if (isOrderActive(o)) stat.activeOrdersCount += 1;
    if (o.status !== 'Cancelled') {
      stat.outstandingBalance = round2(stat.outstandingBalance + o.remainingBalance);
      stat.totalSpent = round2(stat.totalSpent + o.amountPaid);
    }
    orderStats.set(o.customerId, stat);
  }

  const q = (filters.query || '').trim().toLowerCase();

  const matched = dataset.customers
    .filter((c) => {
      if (targetBranchId && c.branchId !== targetBranchId) return false;
      if (filters.status && filters.status !== 'all' && (c.status || 'active') !== filters.status) {
        return false;
      }
      if (dateWindow) {
        const regIso = extractIsoDate(c.createdAt as unknown as string);
        if (!regIso || regIso < dateWindow.startIso || regIso > dateWindow.endIso) return false;
      }
      if (q) {
        const nameMatch = c.fullName.toLowerCase().includes(q);
        const idMatch = c.customerId.toLowerCase().includes(q);
        const emailMatch = (c.email || '').toLowerCase().includes(q);
        const pMatch = phoneMatches(c.phone, q) || phoneMatches(c.altPhone, q);
        if (!nameMatch && !idMatch && !emailMatch && !pMatch) return false;
      }
      if (typeof filters.minActiveOrders === 'number' && filters.minActiveOrders > 0) {
        const stat = orderStats.get(c.customerId);
        if (!stat || stat.activeOrdersCount < filters.minActiveOrders) return false;
      }
      return true;
    })
    .map((c): AiCustomerResultRow => {
      const stat = orderStats.get(c.customerId);
      return {
        customerId: c.customerId,
        fullName: c.fullName,
        phone: c.phone,
        email: c.email || undefined,
        branchId: c.branchId,
        branchName: branchMap.get(c.branchId) || c.branchId,
        status: c.status || 'active',
        registeredAt: extractIsoDate(c.createdAt as unknown as string),
        totalOrders: stat ? stat.totalOrders : c.totalOrders,
        activeOrdersCount: stat ? stat.activeOrdersCount : 0,
        totalSpent: stat ? Math.max(stat.totalSpent, c.totalSpent) : c.totalSpent,
        outstandingBalance: stat ? stat.outstandingBalance : 0,
      };
    });

  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  return {
    totalMatched: matched.length,
    items: matched.slice(0, limit),
    dateRangeLabel: dateWindow?.label,
  };
}

export function searchOrdersDataset(
  dataset: OperationalDataset,
  filters: OrderSearchFilters
): { totalMatched: number; totalValue: number; totalUnpaid: number; items: AiOrderResultRow[]; dateRangeLabel?: string } {
  const branchMap = new Map(dataset.branches.map((b) => [b.branchId, b.name]));
  const targetBranchId = resolveBranchId(filters.branchIdOrName, dataset.branches);
  const dateWindow = resolveDateWindow({
    datePreset: filters.datePreset,
    startDate: filters.startDate,
    endDate: filters.endDate,
    ethiopianMonth: filters.ethiopianMonth,
    ethiopianYear: filters.ethiopianYear,
    calendar: filters.calendar,
  });

  const q = (filters.query || '').trim().toLowerCase();
  const empQ = (filters.employeeQuery || '').trim().toLowerCase();
  const subsetSet =
    filters.orderIdsSubset && filters.orderIdsSubset.length > 0
      ? new Set(filters.orderIdsSubset)
      : null;

  const now = new Date();

  let matched = dataset.orders.filter((o) => {
    if (subsetSet && !subsetSet.has(o.orderId)) return false;
    if (targetBranchId && o.branchId !== targetBranchId) return false;
    if (filters.customerId && o.customerId !== filters.customerId) return false;
    if (!matchesOrderStatusFilter(o.status, filters.orderStatus)) return false;
    if (!matchesPaymentStatusFilter(o, filters.paymentStatus)) return false;
    if (filters.onlyDelayed && !isOrderDelayed(o, now)) return false;
    if (filters.onlyUncollected && !isOrderActive(o)) return false;

    if (empQ && empQ !== 'all') {
      const empName = (o.assignedStaffName || '').toLowerCase();
      const empUid = (o.assignedStaffUid || '').toLowerCase();
      if (empQ === 'unassigned') {
        if (empName || empUid) return false;
      } else if (!empName.includes(empQ) && empUid !== empQ) {
        return false;
      }
    }

    if (dateWindow) {
      const targetIso =
        filters.dateField === 'collection'
          ? extractIsoDate(o.collectedAt || o.expectedDeliveryDate)
          : extractIsoDate(o.registrationDate || (o.createdAt as unknown as string));
      if (!targetIso || targetIso < dateWindow.startIso || targetIso > dateWindow.endIso) {
        return false;
      }
    }

    if (q) {
      const orderNumMatch =
        o.orderId.toLowerCase().includes(q) ||
        o.trackingNumber.toLowerCase().includes(q) ||
        o.receiptNumber.toLowerCase().includes(q);
      const custMatch =
        o.customerName.toLowerCase().includes(q) ||
        o.customerId.toLowerCase().includes(q) ||
        phoneMatches(o.customerPhone, q);
      const branchName = (branchMap.get(o.branchId) || '').toLowerCase();
      const branchMatch = branchName.includes(q);
      const staffMatch = (o.assignedStaffName || '').toLowerCase().includes(q);
      if (!orderNumMatch && !custMatch && !branchMatch && !staffMatch) return false;
    }

    return true;
  });

  if (filters.latestPerBranch) {
    const seenBranches = new Set<string>();
    const perBranch: LaundryOrder[] = [];
    for (const o of matched) {
      if (!seenBranches.has(o.branchId)) {
        seenBranches.add(o.branchId);
        perBranch.push(o);
      }
    }
    matched = perBranch;
  }

  const totalValue = round2(
    matched.filter((o) => o.status !== 'Cancelled').reduce((s, o) => s + o.grandTotal, 0)
  );
  const totalUnpaid = round2(
    matched.filter((o) => o.status !== 'Cancelled').reduce((s, o) => s + o.remainingBalance, 0)
  );

  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);
  const items: AiOrderResultRow[] = matched.slice(0, limit).map((o) => ({
    orderId: o.orderId,
    trackingNumber: o.trackingNumber,
    receiptNumber: o.receiptNumber,
    branchId: o.branchId,
    branchName: branchMap.get(o.branchId) || o.branchId,
    customerId: o.customerId,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    serviceName: o.serviceName,
    status: o.status,
    paymentStatus: o.paymentStatus,
    grandTotal: o.grandTotal,
    amountPaid: o.amountPaid,
    remainingBalance: o.remainingBalance,
    currencyCode: o.currencyCode || 'ETB',
    assignedStaffName: o.assignedStaffName || 'Unassigned',
    registrationDate: o.registrationDate,
    expectedDeliveryDate: o.expectedDeliveryDate,
    collectedAt: o.collectedAt,
    isDelayed: isOrderDelayed(o, now),
  }));

  return {
    totalMatched: matched.length,
    totalValue,
    totalUnpaid,
    items,
    dateRangeLabel: dateWindow?.label,
  };
}

export function computeBranchPerformance(
  dataset: OperationalDataset,
  params?: {
    branchIdOrName?: string;
    datePreset?: string;
    startDate?: string;
    endDate?: string;
    ethiopianMonth?: string | number;
    ethiopianYear?: number;
    calendar?: CalendarSystem;
    sortBy?: 'orders' | 'revenue' | 'customers' | 'pending_orders';
  }
): { branches: AiBranchMetricRow[]; dateRangeLabel?: string } {
  const targetBranchId = resolveBranchId(params?.branchIdOrName, dataset.branches);
  const dateWindow = resolveDateWindow({
    datePreset: params?.datePreset,
    startDate: params?.startDate,
    endDate: params?.endDate,
    ethiopianMonth: params?.ethiopianMonth,
    ethiopianYear: params?.ethiopianYear,
    calendar: params?.calendar,
  });

  const relevantBranches = targetBranchId
    ? dataset.branches.filter((b) => b.branchId === targetBranchId)
    : dataset.branches;

  const rows: AiBranchMetricRow[] = relevantBranches.map((b) => {
    const bOrders = dataset.orders.filter((o) => {
      if (o.branchId !== b.branchId) return false;
      if (!dateWindow) return true;
      const iso = extractIsoDate(o.registrationDate);
      return iso >= dateWindow.startIso && iso <= dateWindow.endIso;
    });
    const bPayments = dataset.payments.filter((p) => {
      if (p.branchId !== b.branchId) return false;
      if (!dateWindow) return true;
      const iso = extractIsoDate(p.paymentDate);
      return iso >= dateWindow.startIso && iso <= dateWindow.endIso;
    });
    const bCustomers = dataset.customers.filter((c) => c.branchId === b.branchId);

    const revenue = round2(
      bPayments.reduce((s, p) => s + (p.type === 'payment' ? p.amount : -p.amount), 0)
    );
    const pendingOrdersCount = bOrders.filter((o) => isOrderActive(o)).length;
    const readyForPickupCount = bOrders.filter((o) =>
      ['Ready for Pickup', 'Ready for Collection'].includes(o.status)
    ).length;
    const outstandingBalance = round2(
      bOrders.filter((o) => o.status !== 'Cancelled').reduce((s, o) => s + o.remainingBalance, 0)
    );

    return {
      branchId: b.branchId,
      branchName: b.name,
      code: b.code,
      isActive: b.isActive,
      customersCount: bCustomers.length,
      ordersCount: bOrders.length,
      pendingOrdersCount,
      readyForPickupCount,
      revenue,
      outstandingBalance,
    };
  });

  const sortBy = params?.sortBy || 'orders';
  rows.sort((a, b) => {
    if (sortBy === 'revenue') return b.revenue - a.revenue;
    if (sortBy === 'customers') return b.customersCount - a.customersCount;
    if (sortBy === 'pending_orders') return b.pendingOrdersCount - a.pendingOrdersCount;
    return b.ordersCount - a.ordersCount;
  });

  return { branches: rows, dateRangeLabel: dateWindow?.label };
}

export function computeEmployeePerformance(
  dataset: OperationalDataset,
  params?: { employeeQuery?: string; branchIdOrName?: string; onlyUnfinished?: boolean }
): AiEmployeeMetricRow[] {
  const branchMap = new Map(dataset.branches.map((b) => [b.branchId, b.name]));
  const targetBranchId = resolveBranchId(params?.branchIdOrName, dataset.branches);
  const empQ = (params?.employeeQuery || '').trim().toLowerCase();

  let staff = dataset.staffList;
  if (targetBranchId) staff = staff.filter((s) => s.branchId === targetBranchId);
  if (empQ) {
    staff = staff.filter(
      (s) =>
        s.fullName.toLowerCase().includes(empQ) ||
        s.email.toLowerCase().includes(empQ) ||
        (s.uid && s.uid.toLowerCase() === empQ)
    );
  }

  return staff
    .map((s): AiEmployeeMetricRow => {
      const assigned = dataset.orders.filter(
        (o) =>
          (s.uid && o.assignedStaffUid === s.uid) ||
          (o.assignedStaffName && o.assignedStaffName.toLowerCase() === s.fullName.toLowerCase())
      );
      const completed = assigned.filter((o) =>
        ['Finished', 'Ready for Pickup', 'Collected', 'Ready for Collection', 'Delivered / Collected'].includes(
          o.status
        )
      ).length;
      const unfinished = assigned.filter((o) => isOrderActive(o)).length;
      return {
        staffId: s.staffId,
        uid: s.uid,
        fullName: s.fullName,
        role: s.role,
        branchId: s.branchId,
        branchName: branchMap.get(s.branchId) || s.branchId,
        assignedOrders: assigned.length,
        unfinishedOrders: unfinished,
        completedOrders: completed,
      };
    })
    .filter((row) => (!params?.onlyUnfinished ? true : row.unfinishedOrders > 0))
    .sort((a, b) => b.assignedOrders - a.assignedOrders);
}

export function computePaymentSummary(
  dataset: OperationalDataset,
  params?: {
    branchIdOrName?: string;
    datePreset?: string;
    startDate?: string;
    endDate?: string;
    ethiopianMonth?: string | number;
    ethiopianYear?: number;
    calendar?: CalendarSystem;
  }
) {
  const branchMap = new Map(dataset.branches.map((b) => [b.branchId, b.name]));
  const targetBranchId = resolveBranchId(params?.branchIdOrName, dataset.branches);
  const dateWindow = resolveDateWindow({
    datePreset: params?.datePreset,
    startDate: params?.startDate,
    endDate: params?.endDate,
    ethiopianMonth: params?.ethiopianMonth,
    ethiopianYear: params?.ethiopianYear,
    calendar: params?.calendar,
  });

  const payments = dataset.payments.filter((p) => {
    if (targetBranchId && p.branchId !== targetBranchId) return false;
    if (!dateWindow) return true;
    const iso = extractIsoDate(p.paymentDate);
    return iso >= dateWindow.startIso && iso <= dateWindow.endIso;
  });

  const grossRevenue = round2(
    payments.filter((p) => p.type === 'payment').reduce((s, p) => s + p.amount, 0)
  );
  const refunds = round2(
    payments.filter((p) => p.type === 'refund').reduce((s, p) => s + p.amount, 0)
  );
  const netRevenue = round2(grossRevenue - refunds);

  const receipts = dataset.paymentReceipts.filter((r) => {
    if (targetBranchId && r.branchId !== targetBranchId) return false;
    return true;
  });
  const pendingReceipts: AiReceiptResultRow[] = receipts
    .filter((r) => r.status === 'Payment Submitted' || r.status === 'Under Verification')
    .map((r) => ({
      receiptId: r.receiptId,
      orderId: r.orderId,
      trackingNumber: r.trackingNumber,
      customerName: r.customerName,
      branchName: branchMap.get(r.branchId) || r.branchId,
      amount: r.amount,
      method: r.method,
      paymentReference: r.paymentReference,
      status: r.status,
      currencyCode: r.currencyCode || 'ETB',
    }));

  const unpaidOrdersSearch = searchOrdersDataset(dataset, {
    branchIdOrName: params?.branchIdOrName,
    paymentStatus: 'unpaid',
    limit: 50,
  });

  return {
    dateRangeLabel: dateWindow?.label || 'All Time',
    paymentsCount: payments.length,
    grossRevenue,
    refunds,
    netRevenue,
    pendingReceiptsCount: pendingReceipts.length,
    pendingReceipts,
    allUploadedReceiptsCount: receipts.length,
    unpaidOrdersCount: unpaidOrdersSearch.totalMatched,
    totalOutstandingBalance: unpaidOrdersSearch.totalUnpaid,
    unpaidOrders: unpaidOrdersSearch.items,
  };
}
