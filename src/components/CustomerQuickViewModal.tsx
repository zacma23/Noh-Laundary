import React, { useMemo } from 'react';
import {
  X,
  User,
  Phone,
  Mail,
  Building2,
  Calendar,
  ShoppingBag,
  Receipt,
  Plus,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatDateOnly,
  formatDateTime,
  formatMoney,
  getPaymentBadgeClasses,
  getStatusColorClasses,
  round2,
} from '../lib/helpers';
import { formatDisplayDate } from '../lib/ethiopianCalendar';
import { isOrderActive, extractIsoDate } from '../lib/searchEngine';
import { Customer, LaundryOrder } from '../types';

interface CustomerQuickViewModalProps {
  customer: Customer;
  onClose: () => void;
  onOpenOrder: (order: LaundryOrder) => void;
  onOpenReceipt: (order: LaundryOrder) => void;
  onNewOrderForCustomer?: (customerId: string) => void;
}

export const CustomerQuickViewModal: React.FC<CustomerQuickViewModalProps> = ({
  customer,
  onClose,
  onOpenOrder,
  onOpenReceipt,
  onNewOrderForCustomer,
}) => {
  const { orders, branches, settings, calendarSystem } = useApp();
  const currency = settings?.currencyCode || 'ETB';

  const branchName = useMemo(
    () => branches.find((b) => b.branchId === customer.branchId)?.name || customer.branchId,
    [branches, customer.branchId]
  );

  const customerOrders = useMemo(
    () => orders.filter((o) => o.customerId === customer.customerId),
    [orders, customer.customerId]
  );

  const activeOrders = useMemo(
    () => customerOrders.filter((o) => isOrderActive(o)),
    [customerOrders]
  );

  const previousOrders = useMemo(
    () => customerOrders.filter((o) => !isOrderActive(o)),
    [customerOrders]
  );

  const outstandingBalance = useMemo(
    () =>
      round2(
        customerOrders
          .filter((o) => o.status !== 'Cancelled')
          .reduce((s, o) => s + o.remainingBalance, 0)
      ),
    [customerOrders]
  );

  const totalSpent = useMemo(
    () =>
      Math.max(
        customer.totalSpent || 0,
        round2(
          customerOrders
            .filter((o) => o.status !== 'Cancelled')
            .reduce((s, o) => s + o.amountPaid, 0)
        )
      ),
    [customer.totalSpent, customerOrders]
  );

  const regIso = extractIsoDate(customer.createdAt as unknown as string);
  const regDual = regIso
    ? `${formatDisplayDate(regIso, calendarSystem)} (${formatDisplayDate(
        regIso,
        calendarSystem === 'ethiopian' ? 'gregorian' : 'ethiopian'
      )})`
    : 'Recorded';

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 truncate">
                  {customer.fullName}
                </h2>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {customer.customerId}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                    (customer.status || 'active') === 'active'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  {customer.status || 'active'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {customer.address || 'No address saved'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close customer profile"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Contact & Registration Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Phone className="w-3.5 h-3.5" />
                <span>Phone</span>
              </div>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {customer.phone}
              </p>
              {customer.altPhone && (
                <p className="font-mono text-[11px] text-slate-500">{customer.altPhone}</p>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Building2 className="w-3.5 h-3.5" />
                <span>Assigned Branch</span>
              </div>
              <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {branchName}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Mail className="w-3.5 h-3.5" />
                <span>Email</span>
              </div>
              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {customer.email || '—'}
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Calendar className="w-3.5 h-3.5" />
                <span>Registered</span>
              </div>
              <p className="font-medium text-slate-900 dark:text-slate-100 text-[11px] leading-snug">
                {regDual}
              </p>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <p className="text-[11px] text-slate-500">Total Orders</p>
              <p className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                {customerOrders.length}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <p className="text-[11px] text-slate-500">Active Orders</p>
              <p className="font-mono text-lg font-bold text-blue-600 dark:text-blue-400 mt-0.5">
                {activeOrders.length}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <p className="text-[11px] text-slate-500">Lifetime Paid</p>
              <p className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {formatMoney(totalSpent, currency)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <p className="text-[11px] text-slate-500">Outstanding Balance</p>
              <p
                className={`font-mono text-lg font-bold mt-0.5 ${
                  outstandingBalance > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {formatMoney(outstandingBalance, currency)}
              </p>
            </div>
          </div>

          {/* Active Orders */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Active Orders ({activeOrders.length})
              </h3>
              {outstandingBalance > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Unpaid balance due
                </span>
              )}
            </div>

            {activeOrders.length === 0 ? (
              <p className="text-xs text-slate-500 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                No currently active laundry orders for this customer.
              </p>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2.5">Order #</th>
                        <th className="text-left font-semibold px-3 py-2.5">Received</th>
                        <th className="text-left font-semibold px-3 py-2.5">Status</th>
                        <th className="text-left font-semibold px-3 py-2.5">Payment</th>
                        <th className="text-right font-semibold px-3 py-2.5">Total / Due</th>
                        <th className="text-right font-semibold px-3 py-2.5">Open</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {activeOrders.map((o) => (
                        <tr key={o.orderId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2.5 font-mono font-semibold text-blue-700 dark:text-blue-400">
                            #{o.trackingNumber}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                            {formatDateOnly(o.registrationDate)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${getStatusColorClasses(
                                o.status
                              )}`}
                            >
                              {o.status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${getPaymentBadgeClasses(
                                o.paymentStatus
                              )}`}
                            >
                              {o.paymentStatus}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            <div>{formatMoney(o.grandTotal, o.currencyCode)}</div>
                            {o.remainingBalance > 0 && (
                              <div className="text-[10px] text-rose-600 dark:text-rose-400">
                                Due: {formatMoney(o.remainingBalance, o.currencyCode)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenReceipt(o)}
                                title="View Receipt"
                                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenOrder(o);
                                }}
                                title="Open in Orders"
                                className="p-1 rounded hover:bg-blue-50 dark:hover:bg-blue-950/60 text-blue-600 dark:text-blue-400 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Previous / Historical Orders */}
          <div className="space-y-2.5">
            <h3 className="font-display font-semibold text-sm text-slate-700 dark:text-slate-300">
              Previous &amp; Completed Orders ({previousOrders.length})
            </h3>
            {previousOrders.length === 0 ? (
              <p className="text-xs text-slate-500">No completed or cancelled orders yet.</p>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-56 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2">Order #</th>
                        <th className="text-left font-semibold px-3 py-2">Date</th>
                        <th className="text-left font-semibold px-3 py-2">Status</th>
                        <th className="text-right font-semibold px-3 py-2">Total</th>
                        <th className="text-right font-semibold px-3 py-2">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {previousOrders.map((o) => (
                        <tr key={o.orderId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2 font-mono font-semibold">#{o.trackingNumber}</td>
                          <td className="px-3 py-2 text-slate-500">
                            {formatDateTime(o.collectedAt || o.registrationDate)}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-semibold ${getStatusColorClasses(
                                o.status
                              )}`}
                            >
                              {o.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {formatMoney(o.grandTotal, o.currencyCode)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(o)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              <Receipt className="w-3 h-3" />
                              Receipt
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
          >
            Close
          </button>
          {onNewOrderForCustomer && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onNewOrderForCustomer(customer.customerId);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Order for {customer.fullName.split(' ')[0]}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
