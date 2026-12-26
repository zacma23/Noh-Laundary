import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  Users,
  RotateCcw,
  Receipt,
  ExternalLink,
  User,
  Download,
  Clock,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  exportCustomersReport,
  exportOrdersToExcel,
  exportOrdersToPDF,
  formatDateOnly,
  formatMoney,
  getPaymentBadgeClasses,
  getStatusColorClasses,
} from '../../lib/helpers';
import { DualDatePicker, DualDateRangeValue } from '../DualDatePicker';
import { searchCustomersDataset, searchOrdersDataset } from '../../lib/searchEngine';
import { ALL_ORDER_STATUSES, Customer, LaundryOrder } from '../../types';

interface GlobalSearchModuleProps {
  initialQuery?: string;
  onOpenCustomer: (customer: Customer) => void;
  onOpenOrder: (order: LaundryOrder) => void;
  onOpenReceipt: (order: LaundryOrder) => void;
}

const PAGE_SIZE = 15;

export const GlobalSearchModule: React.FC<GlobalSearchModuleProps> = ({
  initialQuery = '',
  onOpenCustomer,
  onOpenOrder,
  onOpenReceipt,
}) => {
  const {
    branches,
    filteredCustomers,
    filteredOrders,
    filteredPayments,
    filteredPaymentReceipts,
    filteredStaffList,
    settings,
    isSuperAdmin,
    isAccountant,
    selectedBranchId,
    calendarSystem,
    setCalendarSystem,
  } = useApp();

  const currency = settings?.currencyCode || 'ETB';
  const canPickBranch = isSuperAdmin || isAccountant;

  const [mode, setMode] = useState<'orders' | 'customers'>('orders');
  const [query, setQuery] = useState(initialQuery);
  const [branchFilter, setBranchFilter] = useState<string>(
    selectedBranchId !== 'all' ? selectedBranchId : 'all'
  );
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [employeeFilter, setEmployeeFilter] = useState<string>('all');
  const [dateField, setDateField] = useState<'registration' | 'collection'>('registration');
  const [onlyDelayed, setOnlyDelayed] = useState(false);
  const [onlyUncollected, setOnlyUncollected] = useState(false);
  const [onlyActiveCustomers, setOnlyActiveCustomers] = useState(false);
  const [dateRange, setDateRange] = useState<DualDateRangeValue>({
    preset: 'all',
    startIso: '',
    endIso: '',
    label: 'All Time',
  });
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (initialQuery) {
      setQuery(initialQuery);
      setPage(1);
    }
  }, [initialQuery]);

  const dataset = useMemo(
    () => ({
      branches,
      customers: filteredCustomers,
      orders: filteredOrders,
      payments: filteredPayments,
      paymentReceipts: filteredPaymentReceipts,
      staffList: filteredStaffList,
    }),
    [
      branches,
      filteredCustomers,
      filteredOrders,
      filteredPayments,
      filteredPaymentReceipts,
      filteredStaffList,
    ]
  );

  const effectiveBranch = canPickBranch ? branchFilter : undefined;

  const orderResults = useMemo(() => {
    return searchOrdersDataset(dataset, {
      query,
      branchIdOrName: effectiveBranch,
      orderStatus: statusFilter,
      paymentStatus: paymentFilter,
      employeeQuery: employeeFilter,
      dateField,
      startDate: dateRange.startIso || undefined,
      endDate: dateRange.endIso || undefined,
      calendar: calendarSystem,
      onlyDelayed,
      onlyUncollected,
      limit: 200,
    });
  }, [
    dataset,
    query,
    effectiveBranch,
    statusFilter,
    paymentFilter,
    employeeFilter,
    dateField,
    dateRange,
    calendarSystem,
    onlyDelayed,
    onlyUncollected,
  ]);

  const customerResults = useMemo(() => {
    return searchCustomersDataset(dataset, {
      query,
      branchIdOrName: effectiveBranch,
      startDate: dateRange.startIso || undefined,
      endDate: dateRange.endIso || undefined,
      calendar: calendarSystem,
      minActiveOrders: onlyActiveCustomers ? 1 : undefined,
      limit: 200,
    });
  }, [dataset, query, effectiveBranch, dateRange, calendarSystem, onlyActiveCustomers]);

  const activeItemsCount =
    mode === 'orders' ? orderResults.items.length : customerResults.items.length;
  const totalPages = Math.max(1, Math.ceil(activeItemsCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const pagedOrders = useMemo(
    () => orderResults.items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [orderResults.items, safePage]
  );

  const pagedCustomers = useMemo(
    () => customerResults.items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [customerResults.items, safePage]
  );

  const resetAllFilters = () => {
    setQuery('');
    setBranchFilter('all');
    setStatusFilter('all');
    setPaymentFilter('all');
    setEmployeeFilter('all');
    setDateField('registration');
    setOnlyDelayed(false);
    setOnlyUncollected(false);
    setOnlyActiveCustomers(false);
    setDateRange({ preset: 'all', startIso: '', endIso: '', label: 'All Time' });
    setPage(1);
  };

  const handleExportOrders = (format: 'pdf' | 'excel') => {
    const matchedIds = new Set(orderResults.items.map((r) => r.orderId));
    const rawOrders = filteredOrders.filter((o) => matchedIds.has(o.orderId));
    const title = `Filtered Orders (${dateRange.label})`;
    if (format === 'pdf') {
      exportOrdersToPDF(rawOrders, settings, title, branches);
    } else {
      exportOrdersToExcel(rawOrders, 'noh-laundry-search-orders.xlsx', branches);
    }
  };

  const handleExportCustomers = (format: 'pdf' | 'excel') => {
    const matchedIds = new Set(customerResults.items.map((r) => r.customerId));
    const rawCustomers = filteredCustomers.filter((c) => matchedIds.has(c.customerId));
    exportCustomersReport({
      format,
      customers: rawCustomers,
      branches,
      settings,
      periodLabel: dateRange.label,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Smart Customer &amp; Order Search
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Combine customer, phone, order #, branch, staff, status, payment, and Gregorian or
            Ethiopian calendar date filters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Filters
          </button>
          <button
            type="button"
            onClick={() =>
              mode === 'orders' ? handleExportOrders('pdf') : handleExportCustomers('pdf')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() =>
              mode === 'orders' ? handleExportOrders('excel') : handleExportCustomers('excel')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
        <button
          type="button"
          onClick={() => {
            setMode('orders');
            setPage(1);
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            mode === 'orders'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          Orders ({orderResults.totalMatched})
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('customers');
            setPage(1);
          }}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            mode === 'customers'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Customers ({customerResults.totalMatched})
        </button>
      </div>

      {/* Filter Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        {/* Search bar + primary dropdowns */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder={
                mode === 'orders'
                  ? 'Order #, receipt #, customer name, phone (+251 / 09...), customer ID, or employee...'
                  : 'Full or partial name, phone (+251 / 09...), customer ID, or email...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>

          {canPickBranch && (
            <select
              aria-label="Filter by branch"
              value={branchFilter}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          {mode === 'orders' ? (
            <select
              aria-label="Filter by order status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All Order Statuses</option>
              <option value="pending">Pending (Received / Verification)</option>
              {ALL_ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          ) : (
            <label className="flex items-center gap-2 px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={onlyActiveCustomers}
                onChange={(e) => {
                  setOnlyActiveCustomers(e.target.checked);
                  setPage(1);
                }}
              />
              Only customers with active orders
            </label>
          )}
        </div>

        {/* Secondary Order Filters */}
        {mode === 'orders' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              aria-label="Filter by payment status"
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All Payment Statuses</option>
              <option value="unpaid">Unpaid / Outstanding Balance</option>
              <option value="awaiting_approval">Awaiting Receipt Approval</option>
              <option value="Approved / Paid">Approved / Paid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Rejected">Rejected</option>
              <option value="Refunded">Refunded</option>
            </select>

            <select
              aria-label="Filter by assigned employee"
              value={employeeFilter}
              onChange={(e) => {
                setEmployeeFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="all">All Assigned Employees</option>
              <option value="unassigned">Unassigned Orders</option>
              {filteredStaffList.map((s) => (
                <option key={s.staffId} value={s.fullName}>
                  {s.fullName}
                </option>
              ))}
            </select>

            <select
              aria-label="Date field"
              value={dateField}
              onChange={(e) => {
                setDateField(e.target.value as 'registration' | 'collection');
                setPage(1);
              }}
              className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="registration">Filter by Order Creation Date</option>
              <option value="collection">Filter by Collection / Due Date</option>
            </select>

            <div className="flex items-center gap-3 px-3 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={onlyDelayed}
                  onChange={(e) => {
                    setOnlyDelayed(e.target.checked);
                    setPage(1);
                  }}
                />
                Delayed
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={onlyUncollected}
                  onChange={(e) => {
                    setOnlyUncollected(e.target.checked);
                    setPage(1);
                  }}
                />
                Uncollected
              </label>
            </div>
          </div>
        )}

        {/* Dual Calendar Date Picker */}
        <DualDatePicker
          calendar={calendarSystem}
          onChangeCalendar={setCalendarSystem}
          value={dateRange}
          onChange={(next) => {
            setDateRange(next);
            setPage(1);
          }}
        />
      </div>

      {/* Live Metrics Strip */}
      {mode === 'orders' ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Matched Orders</p>
            <p className="font-mono text-xl font-bold mt-1">{orderResults.totalMatched}</p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total Order Value</p>
            <p className="font-mono text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
              {formatMoney(orderResults.totalValue, currency)}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Unpaid Balance in Selection</p>
            <p className="font-mono text-xl font-bold text-rose-600 dark:text-rose-400 mt-1">
              {formatMoney(orderResults.totalUnpaid, currency)}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Matched Customers</p>
            <p className="font-mono text-xl font-bold mt-1">{customerResults.totalMatched}</p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">With Active Orders</p>
            <p className="font-mono text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
              {customerResults.items.filter((c) => c.activeOrdersCount > 0).length}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-500">Combined Outstanding Balance</p>
            <p className="font-mono text-xl font-bold text-rose-600 dark:text-rose-400 mt-1">
              {formatMoney(
                customerResults.items.reduce((s, c) => s + c.outstandingBalance, 0),
                currency
              )}
            </p>
          </div>
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {mode === 'orders' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Order # / Date</th>
                  <th className="text-left font-semibold px-4 py-3">Customer</th>
                  <th className="text-left font-semibold px-4 py-3">Branch &amp; Staff</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-left font-semibold px-4 py-3">Payment</th>
                  <th className="text-right font-semibold px-4 py-3">Total / Balance</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                      No laundry orders matched your current filter criteria.
                    </td>
                  </tr>
                ) : (
                  pagedOrders.map((row) => {
                    const rawOrder = filteredOrders.find((o) => o.orderId === row.orderId);
                    const rawCustomer = filteredCustomers.find(
                      (c) => c.customerId === row.customerId
                    );
                    return (
                      <tr
                        key={row.orderId}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                              #{row.trackingNumber}
                            </span>
                            {row.isDelayed && (
                              <span
                                title="Past expected delivery date"
                                className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300"
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                Delayed
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3" />
                            {formatDateOnly(row.registrationDate)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => rawCustomer && onOpenCustomer(rawCustomer)}
                            className="text-left hover:underline font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
                          >
                            {row.customerName}
                          </button>
                          <p className="font-mono text-[11px] text-slate-500">
                            {row.customerPhone}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {row.branchName}
                          </p>
                          <p className="text-[11px] text-slate-500">{row.assignedStaffName}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${getStatusColorClasses(
                              row.status
                            )}`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${getPaymentBadgeClasses(
                              row.paymentStatus
                            )}`}
                          >
                            {row.paymentStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {formatMoney(row.grandTotal, row.currencyCode)}
                          </p>
                          {row.remainingBalance > 0 && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-400">
                              Due {formatMoney(row.remainingBalance, row.currencyCode)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {rawOrder && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenReceipt(rawOrder)}
                                title="View / Print Receipt"
                                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenOrder(rawOrder)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-md cursor-pointer"
                              >
                                Open
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Customer / ID</th>
                  <th className="text-left font-semibold px-4 py-3">Phone &amp; Email</th>
                  <th className="text-left font-semibold px-4 py-3">Branch</th>
                  <th className="text-left font-semibold px-4 py-3">Registered</th>
                  <th className="text-right font-semibold px-4 py-3">Orders (Active)</th>
                  <th className="text-right font-semibold px-4 py-3">Outstanding</th>
                  <th className="text-right font-semibold px-4 py-3">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                      No customers matched your search criteria.
                    </td>
                  </tr>
                ) : (
                  pagedCustomers.map((row) => {
                    const rawCustomer = filteredCustomers.find(
                      (c) => c.customerId === row.customerId
                    );
                    return (
                      <tr
                        key={row.customerId}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {row.fullName}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">{row.customerId}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-mono">{row.phone}</p>
                          {row.email && <p className="text-[11px] text-slate-500">{row.email}</p>}
                        </td>
                        <td className="px-4 py-3">{row.branchName}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {row.registeredAt ? formatDateOnly(row.registeredAt) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {row.totalOrders}{' '}
                          <span className="text-blue-600 dark:text-blue-400">
                            ({row.activeOrdersCount})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                          <span
                            className={
                              row.outstandingBalance > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }
                          >
                            {formatMoney(row.outstandingBalance, currency)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {rawCustomer && (
                            <button
                              type="button"
                              onClick={() => onOpenCustomer(rawCustomer)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-md cursor-pointer"
                            >
                              <User className="w-3 h-3" />
                              Inspect
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {safePage} of {totalPages} ({activeItemsCount} shown)
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
