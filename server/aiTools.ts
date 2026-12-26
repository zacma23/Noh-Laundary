import { Type } from '@google/genai';
import type { FunctionDeclaration } from '@google/genai';
import {
  ethiopianToIso,
  formatDisplayDate,
  formatEthiopianDate,
  formatGregorianDate,
  getEthiopianMonthGregorianRange,
  getEthiopianMonthName,
  gregorianToEthiopian,
  parseEthiopianMonthName,
} from '../src/lib/ethiopianCalendar.ts';
import type { CalendarSystem } from '../src/lib/ethiopianCalendar.ts';
import {
  computeBranchPerformance,
  computeEmployeePerformance,
  computePaymentSummary,
  searchCustomersDataset,
  searchOrdersDataset,
} from '../src/lib/searchEngine.ts';
import type { AiStructuredResults } from '../src/types/index.ts';
import type { FullAiWorkspaceData, VerifiedCaller } from './firebaseRest.ts';

export const AI_READ_ONLY_TOOLS: FunctionDeclaration[] = [
  {
    name: 'search_customers',
    description:
      'Search registered Noh Laundry customers by name (full or partial), phone number, exact or partial customer ID, email, branch, registration date (Gregorian or Ethiopian), or minimum active order count. Strictly read-only.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Customer name, phone number (e.g. 0912345678), customer ID (e.g. 1025 or CUST-...), or email.',
        },
        branchNameOrId: {
          type: Type.STRING,
          description: 'Branch name, code, or branchId (e.g. "Bole", "Kazanchis").',
        },
        datePreset: {
          type: Type.STRING,
          description: 'Filter customer registration date by preset: today, yesterday, this_week, this_month, this_year, or all.',
        },
        startDate: {
          type: Type.STRING,
          description: 'Start registration date in Gregorian ISO YYYY-MM-DD.',
        },
        endDate: {
          type: Type.STRING,
          description: 'End registration date in Gregorian ISO YYYY-MM-DD.',
        },
        ethiopianMonth: {
          type: Type.STRING,
          description: 'Ethiopian month name or number 1-13 (e.g. "Hidar", "Meskerem", "3").',
        },
        ethiopianYear: {
          type: Type.INTEGER,
          description: 'Ethiopian year (e.g. 2019).',
        },
        minActiveOrders: {
          type: Type.INTEGER,
          description: 'Minimum number of currently active (non-collected, non-cancelled) orders the customer has (e.g. 4 for "more than three active orders").',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximum rows to return (1 to 100).',
        },
      },
    },
  },
  {
    name: 'search_orders',
    description:
      'Search and filter Noh Laundry orders by order/tracking/receipt number, customer name/phone/ID, branch, assigned employee, order processing status, payment status, Gregorian or Ethiopian date range, delayed status, uncollected status, latest per branch, or filter within the previous conversation result set. Strictly read-only.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Order number, tracking number, receipt number, customer name, customer phone, or customer ID.',
        },
        customerId: {
          type: Type.STRING,
          description: 'Exact customerId to retrieve all orders for that customer.',
        },
        branchNameOrId: {
          type: Type.STRING,
          description: 'Branch name, code, or branchId (e.g. "Bole").',
        },
        employeeNameOrUid: {
          type: Type.STRING,
          description: 'Assigned employee name, UID, or "unassigned".',
        },
        orderStatus: {
          type: Type.STRING,
          description:
            'Order processing stage: pending, Order Received, Payment Pending, Payment Verified, Washing, Drying, Finished, Ready for Pickup, Collected, Cancelled, or all.',
        },
        paymentStatus: {
          type: Type.STRING,
          description:
            'Payment filter: unpaid, paid, partial, awaiting_approval, Payment Submitted, Under Verification, Partially Paid, Approved / Paid, Rejected, or all.',
        },
        dateField: {
          type: Type.STRING,
          description: 'Which date to filter on: "registration" (default) or "collection".',
        },
        datePreset: {
          type: Type.STRING,
          description: 'Date preset: today, yesterday, this_week, this_month, this_year, or all.',
        },
        startDate: {
          type: Type.STRING,
          description: 'Start date in Gregorian ISO YYYY-MM-DD.',
        },
        endDate: {
          type: Type.STRING,
          description: 'End date in Gregorian ISO YYYY-MM-DD.',
        },
        ethiopianMonth: {
          type: Type.STRING,
          description: 'Ethiopian month name or number 1-13 (e.g. "Hidar", "Tikimt").',
        },
        ethiopianYear: {
          type: Type.INTEGER,
          description: 'Ethiopian year (e.g. 2019).',
        },
        onlyDelayed: {
          type: Type.BOOLEAN,
          description: 'If true, return only active orders past their expected delivery date.',
        },
        onlyUncollected: {
          type: Type.BOOLEAN,
          description: 'If true, return only orders that have not yet been collected or cancelled.',
        },
        latestPerBranch: {
          type: Type.BOOLEAN,
          description: 'If true, return the most recent order from each branch.',
        },
        filterPreviousOrderIds: {
          type: Type.BOOLEAN,
          description: 'Set true for follow-up questions like "Which ones are ready?" or "What about unpaid ones?" to narrow the previously displayed order list.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximum rows to return (1 to 100).',
        },
      },
    },
  },
  {
    name: 'get_payment_and_revenue_summary',
    description:
      'Retrieve revenue totals, refunds, unpaid balances, payment receipts awaiting approval, customers who uploaded payment receipts, and optional branch revenue comparison for any Gregorian or Ethiopian date range. Strictly read-only.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        branchNameOrId: {
          type: Type.STRING,
          description: 'Optional branch filter (name, code, or branchId).',
        },
        datePreset: {
          type: Type.STRING,
          description: 'Date preset: today, yesterday, this_week, this_month, this_year, or all.',
        },
        startDate: {
          type: Type.STRING,
          description: 'Start date in Gregorian ISO YYYY-MM-DD.',
        },
        endDate: {
          type: Type.STRING,
          description: 'End date in Gregorian ISO YYYY-MM-DD.',
        },
        ethiopianMonth: {
          type: Type.STRING,
          description: 'Ethiopian month name or number 1-13.',
        },
        ethiopianYear: {
          type: Type.INTEGER,
          description: 'Ethiopian year (e.g. 2019).',
        },
        compareBranches: {
          type: Type.BOOLEAN,
          description: 'If true, include branch-by-branch revenue comparison and chart data.',
        },
        includePendingReceipts: {
          type: Type.BOOLEAN,
          description: 'If true, include the list of payment receipts awaiting verification/approval.',
        },
        includeUnpaidOrders: {
          type: Type.BOOLEAN,
          description: 'If true, include orders with unpaid balances.',
        },
      },
    },
  },
  {
    name: 'get_branch_performance',
    description:
      'Compare and inspect performance across Noh Laundry branches: order volume, customer count, pending orders, ready-for-pickup orders, revenue, and outstanding balances. Strictly read-only.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        branchNameOrId: {
          type: Type.STRING,
          description: 'Optional specific branch name, code, or branchId.',
        },
        datePreset: {
          type: Type.STRING,
          description: 'Optional date preset: today, yesterday, this_week, this_month, this_year, or all.',
        },
        startDate: { type: Type.STRING, description: 'Optional start ISO YYYY-MM-DD.' },
        endDate: { type: Type.STRING, description: 'Optional end ISO YYYY-MM-DD.' },
        ethiopianMonth: { type: Type.STRING, description: 'Optional Ethiopian month name or 1-13.' },
        ethiopianYear: { type: Type.INTEGER, description: 'Optional Ethiopian year.' },
        sortBy: {
          type: Type.STRING,
          description: 'Sort metric: orders, revenue, customers, or pending_orders.',
        },
      },
    },
  },
  {
    name: 'get_employee_workload',
    description:
      'Inspect employee assignments, unfinished orders, and completed orders for all employees or a specific employee. Strictly read-only.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        employeeNameOrUid: {
          type: Type.STRING,
          description: 'Optional employee name, email, or UID.',
        },
        branchNameOrId: {
          type: Type.STRING,
          description: 'Optional branch filter.',
        },
        onlyUnfinished: {
          type: Type.BOOLEAN,
          description: 'If true, include unfinished orders list for matching employee(s).',
        },
      },
    },
  },
  {
    name: 'convert_calendar_date',
    description:
      'Convert dates accurately between the Gregorian Calendar and Ethiopian (Ge\'ez) Calendar, or convert an Ethiopian month/year (e.g. Hidar 2019) to its exact Gregorian ISO date range.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        direction: {
          type: Type.STRING,
          description: 'gregorian_to_ethiopian, ethiopian_to_gregorian, or ethiopian_month_range.',
        },
        gregorianDate: {
          type: Type.STRING,
          description: 'Gregorian date YYYY-MM-DD (for gregorian_to_ethiopian).',
        },
        ethiopianYear: {
          type: Type.INTEGER,
          description: 'Ethiopian year (e.g. 2019).',
        },
        ethiopianMonth: {
          type: Type.STRING,
          description: 'Ethiopian month name or number 1-13 (e.g. "Hidar" or "3").',
        },
        ethiopianDay: {
          type: Type.INTEGER,
          description: 'Ethiopian day 1-30 (or 1-6 for Pagume).',
        },
      },
      required: ['direction'],
    },
  },
  {
    name: 'get_catalog_and_business_overview',
    description:
      'Retrieve Noh Laundry system overview: active branches, clothing categories with official ETB prices, laundry service tiers, and overall system counts (total customers, orders, pending receipts). Strictly read-only.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

function cleanStr(val: unknown, maxLen = 120): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function cleanInt(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

function cleanBool(val: unknown): boolean {
  return val === true;
}

export interface ToolExecutionContext {
  caller: VerifiedCaller;
  workspace: FullAiWorkspaceData;
  calendar: CalendarSystem;
  previousOrderIds: string[];
  previousCustomerIds: string[];
  structuredResults: AiStructuredResults;
}

/**
 * Executes a validated, strictly read-only operational tool respecting caller branch permissions.
 */
export function executeValidatedAiTool(
  toolName: string,
  rawArgs: Record<string, unknown> | undefined,
  ctx: ToolExecutionContext
): Record<string, unknown> {
  const args = rawArgs || {};
  const currency = ctx.workspace.businessSettings?.currencyCode || 'ETB';

  // Enforce branch isolation for Branch Admin regardless of what prompt or AI requests
  const safeBranchArg = ctx.caller.enforcedBranchId
    ? ctx.caller.enforcedBranchId
    : cleanStr(args.branchNameOrId, 100);

  if (toolName === 'search_customers') {
    const res = searchCustomersDataset(ctx.workspace.dataset, {
      query: cleanStr(args.query, 120),
      branchIdOrName: safeBranchArg,
      datePreset: cleanStr(args.datePreset, 30) as
        | 'all'
        | 'today'
        | 'yesterday'
        | 'this_week'
        | 'this_month'
        | 'this_year'
        | undefined,
      startDate: cleanStr(args.startDate, 20),
      endDate: cleanStr(args.endDate, 20),
      ethiopianMonth: cleanStr(args.ethiopianMonth, 30),
      ethiopianYear: cleanInt(args.ethiopianYear, 1900, 2200),
      calendar: ctx.calendar,
      minActiveOrders: cleanInt(args.minActiveOrders, 0, 500),
      limit: cleanInt(args.limit, 1, 100) ?? 30,
    });

    ctx.structuredResults.customers = res.items;
    ctx.structuredResults.resultType = ctx.structuredResults.orders?.length ? 'mixed' : 'customers';
    ctx.structuredResults.summaryStats = [
      { label: 'Matching Customers', value: String(res.totalMatched) },
      {
        label: 'Total Registered (Scope)',
        value: String(ctx.workspace.dataset.customers.length),
      },
      ...(res.dateRangeLabel ? [{ label: 'Date Filter', value: res.dateRangeLabel }] : []),
    ];

    return {
      totalMatched: res.totalMatched,
      totalRegisteredInScope: ctx.workspace.dataset.customers.length,
      dateRangeApplied: res.dateRangeLabel || 'All Time',
      branchRestrictedTo: ctx.caller.enforcedBranchId || 'All Branches',
      customers: res.items.slice(0, 30).map((c) => ({
        ...c,
        registeredDisplayDate: formatDisplayDate(c.registeredAt, ctx.calendar, { includeDual: true }),
      })),
    };
  }

  if (toolName === 'search_orders') {
    const usePrev = cleanBool(args.filterPreviousOrderIds) && ctx.previousOrderIds.length > 0;
    const res = searchOrdersDataset(ctx.workspace.dataset, {
      query: cleanStr(args.query, 120),
      customerId: cleanStr(args.customerId, 80),
      branchIdOrName: safeBranchArg,
      employeeQuery: cleanStr(args.employeeNameOrUid, 100),
      orderStatus: cleanStr(args.orderStatus, 60),
      paymentStatus: cleanStr(args.paymentStatus, 60),
      dateField: cleanStr(args.dateField, 20) === 'collection' ? 'collection' : 'registration',
      datePreset: cleanStr(args.datePreset, 30) as
        | 'all'
        | 'today'
        | 'yesterday'
        | 'this_week'
        | 'this_month'
        | 'this_year'
        | undefined,
      startDate: cleanStr(args.startDate, 20),
      endDate: cleanStr(args.endDate, 20),
      ethiopianMonth: cleanStr(args.ethiopianMonth, 30),
      ethiopianYear: cleanInt(args.ethiopianYear, 1900, 2200),
      calendar: ctx.calendar,
      onlyDelayed: cleanBool(args.onlyDelayed),
      onlyUncollected: cleanBool(args.onlyUncollected),
      latestPerBranch: cleanBool(args.latestPerBranch),
      orderIdsSubset: usePrev ? ctx.previousOrderIds : undefined,
      limit: cleanInt(args.limit, 1, 100) ?? 40,
    });

    ctx.structuredResults.orders = res.items;
    ctx.structuredResults.resultType = ctx.structuredResults.customers?.length ? 'mixed' : 'orders';
    ctx.structuredResults.summaryStats = [
      { label: 'Matching Orders', value: String(res.totalMatched) },
      { label: 'Total Value', value: `${res.totalValue.toLocaleString('en-US')} ${currency}` },
      { label: 'Unpaid Balance', value: `${res.totalUnpaid.toLocaleString('en-US')} ${currency}` },
      ...(res.dateRangeLabel ? [{ label: 'Period', value: res.dateRangeLabel }] : []),
    ];

    return {
      totalMatched: res.totalMatched,
      totalValue: res.totalValue,
      totalUnpaidBalance: res.totalUnpaid,
      currency,
      dateRangeApplied: res.dateRangeLabel || 'All Time',
      filteredFromPreviousResults: usePrev,
      orders: res.items.slice(0, 35).map((o) => ({
        ...o,
        registrationDisplayDate: formatDisplayDate(o.registrationDate, ctx.calendar, {
          includeDual: true,
        }),
        expectedDeliveryDisplayDate: formatDisplayDate(o.expectedDeliveryDate, ctx.calendar),
      })),
    };
  }

  if (toolName === 'get_payment_and_revenue_summary') {
    const summary = computePaymentSummary(ctx.workspace.dataset, {
      branchIdOrName: safeBranchArg,
      datePreset: cleanStr(args.datePreset, 30),
      startDate: cleanStr(args.startDate, 20),
      endDate: cleanStr(args.endDate, 20),
      ethiopianMonth: cleanStr(args.ethiopianMonth, 30),
      ethiopianYear: cleanInt(args.ethiopianYear, 1900, 2200),
      calendar: ctx.calendar,
    });

    ctx.structuredResults.summaryStats = [
      { label: 'Net Revenue', value: `${summary.netRevenue.toLocaleString('en-US')} ${currency}`, detail: summary.dateRangeLabel },
      { label: 'Awaiting Approval', value: `${summary.pendingReceiptsCount} receipts` },
      { label: 'Unpaid Orders', value: String(summary.unpaidOrdersCount) },
      { label: 'Outstanding Due', value: `${summary.totalOutstandingBalance.toLocaleString('en-US')} ${currency}` },
    ];

    if (cleanBool(args.includePendingReceipts) || summary.pendingReceiptsCount > 0) {
      ctx.structuredResults.receipts = summary.pendingReceipts;
    }
    if (cleanBool(args.includeUnpaidOrders)) {
      ctx.structuredResults.orders = summary.unpaidOrders;
    }

    let branchComparison = undefined;
    if (cleanBool(args.compareBranches)) {
      const perf = computeBranchPerformance(ctx.workspace.dataset, {
        branchIdOrName: safeBranchArg,
        datePreset: cleanStr(args.datePreset, 30),
        startDate: cleanStr(args.startDate, 20),
        endDate: cleanStr(args.endDate, 20),
        ethiopianMonth: cleanStr(args.ethiopianMonth, 30),
        ethiopianYear: cleanInt(args.ethiopianYear, 1900, 2200),
        calendar: ctx.calendar,
        sortBy: 'revenue',
      });
      branchComparison = perf.branches;
      ctx.structuredResults.branches = perf.branches;
      ctx.structuredResults.chart = {
        title: `Revenue by Branch (${summary.dateRangeLabel})`,
        metricLabel: `Revenue (${currency})`,
        data: perf.branches.map((b) => ({
          name: b.code || b.branchName.slice(0, 14),
          value: b.revenue,
          secondaryValue: b.ordersCount,
        })),
      };
    }

    ctx.structuredResults.resultType = 'mixed';
    return {
      currency,
      dateRangeApplied: summary.dateRangeLabel,
      paymentsCount: summary.paymentsCount,
      grossRevenue: summary.grossRevenue,
      refunds: summary.refunds,
      netRevenue: summary.netRevenue,
      pendingReceiptsCount: summary.pendingReceiptsCount,
      allUploadedReceiptsCount: summary.allUploadedReceiptsCount,
      pendingReceipts: summary.pendingReceipts.slice(0, 25),
      unpaidOrdersCount: summary.unpaidOrdersCount,
      totalOutstandingBalance: summary.totalOutstandingBalance,
      unpaidOrdersSample: summary.unpaidOrders.slice(0, 15),
      branchComparison,
    };
  }

  if (toolName === 'get_branch_performance') {
    const sortByRaw = cleanStr(args.sortBy, 30);
    const sortBy = (
      ['orders', 'revenue', 'customers', 'pending_orders'].includes(sortByRaw || '')
        ? sortByRaw
        : 'orders'
    ) as 'orders' | 'revenue' | 'customers' | 'pending_orders';

    const perf = computeBranchPerformance(ctx.workspace.dataset, {
      branchIdOrName: safeBranchArg,
      datePreset: cleanStr(args.datePreset, 30),
      startDate: cleanStr(args.startDate, 20),
      endDate: cleanStr(args.endDate, 20),
      ethiopianMonth: cleanStr(args.ethiopianMonth, 30),
      ethiopianYear: cleanInt(args.ethiopianYear, 1900, 2200),
      calendar: ctx.calendar,
      sortBy,
    });

    ctx.structuredResults.branches = perf.branches;
    ctx.structuredResults.resultType = 'branches';
    const topBranch = perf.branches[0];
    ctx.structuredResults.summaryStats = [
      { label: 'Branches Analyzed', value: String(perf.branches.length) },
      ...(topBranch
        ? [
            { label: 'Top Branch', value: topBranch.branchName, detail: `${topBranch.ordersCount} orders` },
            {
              label: 'Top Branch Revenue',
              value: `${topBranch.revenue.toLocaleString('en-US')} ${currency}`,
            },
          ]
        : []),
    ];
    ctx.structuredResults.chart = {
      title: `Branch Performance (${sortBy.replace('_', ' ')})`,
      metricLabel: sortBy === 'revenue' ? `Revenue (${currency})` : 'Orders',
      data: perf.branches.map((b) => ({
        name: b.code || b.branchName.slice(0, 14),
        value:
          sortBy === 'revenue'
            ? b.revenue
            : sortBy === 'customers'
              ? b.customersCount
              : sortBy === 'pending_orders'
                ? b.pendingOrdersCount
                : b.ordersCount,
      })),
    };

    return {
      currency,
      dateRangeApplied: perf.dateRangeLabel || 'All Time',
      sortedBy: sortBy,
      branches: perf.branches,
    };
  }

  if (toolName === 'get_employee_workload') {
    const empQuery = cleanStr(args.employeeNameOrUid, 100);
    const onlyUnfinished = cleanBool(args.onlyUnfinished);
    const rows = computeEmployeePerformance(ctx.workspace.dataset, {
      employeeQuery: empQuery,
      branchIdOrName: safeBranchArg,
      onlyUnfinished,
    });

    ctx.structuredResults.employees = rows;
    ctx.structuredResults.resultType = 'employees';

    let unfinishedOrders = undefined;
    if (onlyUnfinished || empQuery) {
      const ordersRes = searchOrdersDataset(ctx.workspace.dataset, {
        branchIdOrName: safeBranchArg,
        employeeQuery: empQuery,
        onlyUncollected: onlyUnfinished,
        limit: 30,
      });
      unfinishedOrders = ordersRes.items;
      if (ordersRes.items.length > 0) {
        ctx.structuredResults.orders = ordersRes.items;
        ctx.structuredResults.resultType = 'mixed';
      }
    }

    ctx.structuredResults.summaryStats = [
      { label: 'Employees Analyzed', value: String(rows.length) },
      {
        label: 'Total Assigned Orders',
        value: String(rows.reduce((s, r) => s + r.assignedOrders, 0)),
      },
      {
        label: 'Total Completed',
        value: String(rows.reduce((s, r) => s + r.completedOrders, 0)),
      },
    ];

    return {
      employees: rows,
      unfinishedOrdersSample: unfinishedOrders?.slice(0, 20),
    };
  }

  if (toolName === 'convert_calendar_date') {
    const direction = cleanStr(args.direction, 40) || 'gregorian_to_ethiopian';
    if (direction === 'gregorian_to_ethiopian') {
      const gStr = cleanStr(args.gregorianDate, 30);
      if (!gStr) return { error: 'Missing gregorianDate (YYYY-MM-DD).' };
      const et = gregorianToEthiopian(gStr);
      if (!et) return { error: `Invalid Gregorian date: ${gStr}` };
      return {
        gregorian: formatGregorianDate(gStr, true),
        gregorianIso: gStr,
        ethiopian: formatEthiopianDate(gStr, true),
        ethiopianParts: { ...et, monthName: getEthiopianMonthName(et.month) },
      };
    }

    const ethYear = cleanInt(args.ethiopianYear, 1900, 2200);
    const ethMonth = args.ethiopianMonth ? parseEthiopianMonthName(String(args.ethiopianMonth)) : null;
    if (!ethYear || !ethMonth) {
      return { error: 'Please specify a valid Ethiopian year and month name/number (1-13).' };
    }

    if (direction === 'ethiopian_month_range') {
      return getEthiopianMonthGregorianRange(ethYear, ethMonth);
    }

    const ethDay = cleanInt(args.ethiopianDay, 1, 30) ?? 1;
    const iso = ethiopianToIso(ethYear, ethMonth, ethDay);
    return {
      ethiopian: `${getEthiopianMonthName(ethMonth)} ${ethDay}, ${ethYear} EC`,
      gregorianIso: iso,
      gregorian: formatGregorianDate(iso, true),
    };
  }

  if (toolName === 'get_catalog_and_business_overview') {
    return {
      businessName: ctx.workspace.businessSettings?.businessName || 'Noh Laundry',
      currency,
      totalBranches: ctx.workspace.dataset.branches.length,
      activeBranches: ctx.workspace.dataset.branches
        .filter((b) => b.isActive)
        .map((b) => ({ branchId: b.branchId, name: b.name, code: b.code, address: b.address })),
      totalCustomersInScope: ctx.workspace.dataset.customers.length,
      totalOrdersInScope: ctx.workspace.dataset.orders.length,
      pendingReceiptsCount: ctx.workspace.dataset.paymentReceipts.filter(
        (r) => r.status === 'Payment Submitted' || r.status === 'Under Verification'
      ).length,
      clothingCategories: ctx.workspace.clothingTypes.map((c) => ({
        name: c.name,
        category: c.category,
        basePrice: c.basePrice,
        isActive: c.isActive,
      })),
      laundryServices: ctx.workspace.laundryServices.map((s) => ({
        name: s.name,
        multiplier: s.priceMultiplier,
        flatSurcharge: s.flatSurcharge,
        expectedHours: s.expectedHours,
        isExpress: s.isExpress,
      })),
    };
  }

  return { error: `Unknown or disallowed tool: ${toolName}` };
}
