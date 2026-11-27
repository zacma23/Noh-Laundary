import React, { useMemo } from 'react';
import {
  Building2,
  Users,
  UserCog,
  ShoppingBag,
  FileCheck2,
  Wallet,
  PackageCheck,
  AlertCircle,
  Plus,
  Receipt,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatDateTime,
  formatMoney,
  formatMoneyShort,
  getPaymentBadgeClasses,
  getStatusColorClasses,
  round2,
} from '../../lib/helpers';
import { LaundryOrder } from '../../types';

interface BranchAdminDashboardProps {
  onNewOrder: () => void;
  onNavigate: (tab: string) => void;
  onOpenReceipt: (order: LaundryOrder) => void;
}

export const BranchAdminDashboard: React.FC<BranchAdminDashboardProps> = ({
  onNewOrder,
  onNavigate,
  onOpenReceipt,
}) => {
  const {
    userAccount,
    branches,
    selectedBranchId,
    filteredOrders,
    filteredCustomers,
    filteredPayments,
    filteredPaymentReceipts,
    filteredStaffList,
    settings,
  } = useApp();

  const currency = settings?.currencyCode || 'ETB';
  const activeBranchId =
    selectedBranchId !== 'all' ? selectedBranchId : userAccount?.branchId || 'branch_main';
  const currentBranch = branches.find((b) => b.branchId === activeBranchId);

  const stats = useMemo(() => {
    const activeOrders = filteredOrders.filter((o) => o.status !== 'Cancelled');
    const pendingReceipts = filteredPaymentReceipts.filter(
      (r) => r.status === 'Payment Submitted' || r.status === 'Under Verification'
    );
    const inProcessing = activeOrders.filter((o) =>
      ['Payment Verified', 'Washing', 'Drying', 'Finished'].includes(o.status)
    ).length;
    const readyForPickup = activeOrders.filter((o) => o.status === 'Ready for Pickup').length;
    const branchRevenue = round2(
      filteredPayments.reduce(
        (sum, p) => (p.type === 'payment' ? sum + p.amount : sum - p.amount),
        0
      )
    );
    const pendingBalance = round2(
      activeOrders.reduce((sum, o) => sum + (o.remainingBalance || 0), 0)
    );

    return {
      totalCustomers: filteredCustomers.length,
      totalEmployees: filteredStaffList.filter((s) => s.status === 'active').length,
      totalOrders: filteredOrders.length,
      pendingReceiptsCount: pendingReceipts.length,
      inProcessing,
      readyForPickup,
      branchRevenue,
      pendingBalance,
      recentOrders: filteredOrders.slice(0, 8),
      pendingReceipts: pendingReceipts.slice(0, 5),
    };
  }, [
    filteredOrders,
    filteredCustomers,
    filteredPayments,
    filteredPaymentReceipts,
    filteredStaffList,
  ]);

  const kpis = [
    {
      label: 'Branch Revenue',
      value: formatMoneyShort(stats.branchRevenue, currency),
      sub: 'Verified branch collections',
      icon: Wallet,
      color: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Receipts Pending Review',
      value: String(stats.pendingReceiptsCount),
      sub: 'Awaiting branch verification',
      icon: FileCheck2,
      color: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Pending Balances',
      value: formatMoneyShort(stats.pendingBalance, currency),
      sub: 'Outstanding receivables',
      icon: AlertCircle,
      color: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Branch Orders',
      value: String(stats.totalOrders),
      sub: `${stats.inProcessing} actively processing`,
      icon: ShoppingBag,
      color: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Ready for Pickup',
      value: String(stats.readyForPickup),
      sub: 'Customers notified',
      icon: PackageCheck,
      color: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Branch Customers',
      value: String(stats.totalCustomers),
      sub: 'Registered at this branch',
      icon: Users,
      color: 'text-sky-600 dark:text-sky-400',
    },
    {
      label: 'Branch Employees',
      value: String(stats.totalEmployees),
      sub: 'Assigned staff',
      icon: UserCog,
      color: 'text-slate-600 dark:text-slate-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <Building2 className="w-3.5 h-3.5" />
            <span>{currentBranch ? `${currentBranch.name} (${currentBranch.code})` : 'Assigned Branch'}</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            Branch Operations Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage branch customers, verify customer receipts, assign employees, and oversee daily pickup readiness.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('accounting')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Review Receipts ({stats.pendingReceiptsCount})
          </button>
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Branch Order
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-start justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{k.label}</p>
                <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                  {k.value}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{k.sub}</p>
              </div>
              <div className={`p-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 ${k.color}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Pending Payment Receipts Queue + Recent Branch Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="font-display font-semibold text-base">Recent Branch Orders</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest laundry orders registered under this branch
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Manage All
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.recentOrders.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No orders registered for this branch yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-left font-semibold px-4 py-2.5">Order #</th>
                    <th className="text-left font-semibold px-4 py-2.5">Customer</th>
                    <th className="text-left font-semibold px-4 py-2.5">Status</th>
                    <th className="text-left font-semibold px-4 py-2.5">Payment</th>
                    <th className="text-right font-semibold px-4 py-2.5">Total</th>
                    <th className="text-right font-semibold px-4 py-2.5">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stats.recentOrders.map((order) => (
                    <tr key={order.orderId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-semibold text-blue-700 dark:text-blue-400">
                        #{order.trackingNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {order.customerName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {order.assignedStaffName
                            ? `Assigned: ${order.assignedStaffName}`
                            : 'Unassigned'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusColorClasses(order.status)}`}
                        >
                          {order.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getPaymentBadgeClasses(order.paymentStatus)}`}
                        >
                          {order.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                        {formatMoney(order.grandTotal, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                        >
                          <Receipt className="w-3 h-3" />
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display font-semibold text-base">Receipts Pending Approval</h2>
            <button
              type="button"
              onClick={() => onNavigate('accounting')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Review All
            </button>
          </div>
          {stats.pendingReceipts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              All uploaded customer payment receipts have been reviewed.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.pendingReceipts.map((r) => (
                <div key={r.receiptId} className="px-5 py-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {r.customerName}
                    </span>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      {formatMoney(r.amount, r.currencyCode)}
                    </span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 font-mono">
                    #{r.trackingNumber} · {r.method} · Ref: {r.paymentReference}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {r.createdAt?.toDate
                      ? formatDateTime(r.createdAt.toDate().toISOString())
                      : 'Just now'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
