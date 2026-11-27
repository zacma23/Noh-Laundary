import React, { useMemo } from 'react';
import {
  ShoppingBag,
  Clock,
  CheckCircle2,
  CreditCard,
  Wallet,
  Plus,
  Receipt,
  Bell,
  Check,
  Upload,
  Building2,
  PackageCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatDateTime,
  formatMoney,
  formatMoneyShort,
  getPaymentBadgeClasses,
  getStatusColorClasses,
} from '../../lib/helpers';
import { LaundryOrder, ORDER_STATUS_FLOW } from '../../types';

interface CustomerDashboardProps {
  onNewOrder: () => void;
  onNavigate: (tab: string) => void;
  onOpenReceipt: (order: LaundryOrder) => void;
  onUploadReceipt: (order: LaundryOrder) => void;
}

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({
  onNewOrder,
  onNavigate,
  onOpenReceipt,
  onUploadReceipt,
}) => {
  const {
    firebaseUser,
    branches,
    orders,
    payments,
    paymentReceipts,
    notifications,
    myCustomerProfile,
    settings,
  } = useApp();
  const currency = settings?.currencyCode || 'ETB';

  const myOrders = useMemo(
    () => orders.filter((o) => o.customerUid === firebaseUser?.uid),
    [orders, firebaseUser?.uid]
  );

  const myPayments = useMemo(
    () => payments.filter((p) => p.customerUid === firebaseUser?.uid),
    [payments, firebaseUser?.uid]
  );

  const myReceipts = useMemo(
    () => paymentReceipts.filter((r) => r.customerUid === firebaseUser?.uid),
    [paymentReceipts, firebaseUser?.uid]
  );

  const myNotifications = useMemo(
    () => notifications.filter((n) => n.recipientUid === firebaseUser?.uid),
    [notifications, firebaseUser?.uid]
  );

  const preferredBranch = useMemo(
    () => branches.find((b) => b.branchId === myCustomerProfile?.branchId),
    [branches, myCustomerProfile?.branchId]
  );

  const stats = useMemo(() => {
    const active = myOrders.filter((o) => !['Collected', 'Cancelled'].includes(o.status));
    const completed = myOrders.filter((o) => o.status === 'Collected');
    const readyOrders = myOrders.filter((o) => o.status === 'Ready for Pickup');
    const pendingPayment = myOrders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + (o.remainingBalance || 0), 0);
    const totalAmount = myOrders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + (o.grandTotal || 0), 0);

    return {
      total: myOrders.length,
      activeCount: active.length,
      completedCount: completed.length,
      readyOrders,
      pendingPayment,
      totalAmount,
      latestOrder: myOrders[0] || null,
    };
  }, [myOrders]);

  const latestStepIdx = stats.latestOrder
    ? ORDER_STATUS_FLOW.indexOf(stats.latestOrder.status)
    : -1;

  const latestCanUploadReceipt =
    stats.latestOrder &&
    stats.latestOrder.status !== 'Cancelled' &&
    stats.latestOrder.remainingBalance > 0 &&
    ['Unpaid', 'Rejected', 'Partially Paid'].includes(stats.latestOrder.paymentStatus);

  const latestReceiptForOrder = stats.latestOrder
    ? myReceipts.find((r) => r.orderId === stats.latestOrder?.orderId)
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {preferredBranch && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <Building2 className="w-3.5 h-3.5" />
              <span>Preferred Branch: {preferredBranch.name}</span>
            </div>
          )}
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
            My Noh Laundry Portal
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create orders with automatic ETB pricing, upload payment receipts, and track pickup readiness.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Branch &amp; Profile
          </button>
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Submit Laundry Order
          </button>
        </div>
      </div>

      {/* Ready-for-Pickup Highlight Banner */}
      {stats.readyOrders.length > 0 && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-emerald-600 text-white shrink-0">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div className="text-xs sm:text-sm">
              <p className="font-bold text-emerald-900 dark:text-emerald-200">
                Your laundry is ready for pickup! ({stats.readyOrders.length}{' '}
                {stats.readyOrders.length === 1 ? 'order' : 'orders'})
              </p>
              <p className="text-emerald-800 dark:text-emerald-300 mt-0.5">
                Orders ready:{' '}
                {stats.readyOrders.map((o) => `#${o.trackingNumber}`).join(', ')}. Bring your QR
                receipt when visiting Noh Laundry.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenReceipt(stats.readyOrders[0])}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shrink-0 cursor-pointer"
          >
            Open Pickup QR Receipt
          </button>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>My Orders</span>
            <ShoppingBag className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums">{stats.total}</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active Orders</span>
            <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums">{stats.activeCount}</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Collected</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="font-mono text-2xl font-bold tabular-nums">{stats.completedCount}</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Balance Due</span>
            <CreditCard className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="font-mono text-xl font-bold tabular-nums">
            {formatMoneyShort(stats.pendingPayment, currency)}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Spend</span>
            <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="font-mono text-xl font-bold tabular-nums">
            {formatMoneyShort(stats.totalAmount, currency)}
          </p>
          {myCustomerProfile && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {myCustomerProfile.loyaltyPoints} loyalty points
            </p>
          )}
        </div>
      </div>

      {/* Latest Order Live 8-Stage Tracker */}
      {stats.latestOrder ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Latest Order Status</p>
              <div className="flex flex-wrap items-center gap-2.5 mt-1">
                <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100 font-mono">
                  #{stats.latestOrder.trackingNumber}
                </h2>
                <span
                  className={`inline-flex px-2.5 py-0.5 rounded-md border text-xs font-semibold ${getStatusColorClasses(stats.latestOrder.status)}`}
                >
                  {stats.latestOrder.status}
                </span>
                <span
                  className={`inline-flex px-2.5 py-0.5 rounded-md border text-xs font-semibold ${getPaymentBadgeClasses(stats.latestOrder.paymentStatus)}`}
                >
                  {stats.latestOrder.paymentStatus}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {latestCanUploadReceipt && (
                <button
                  type="button"
                  onClick={() => onUploadReceipt(stats.latestOrder!)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Payment Receipt
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenReceipt(stats.latestOrder!)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                Order Receipt
              </button>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg cursor-pointer"
              >
                All Orders
              </button>
            </div>
          </div>

          {latestReceiptForOrder?.status === 'Rejected' && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              <strong>Receipt Rejected:</strong> {latestReceiptForOrder.rejectionReason || 'Please upload a clearer payment receipt.'}
            </div>
          )}

          {stats.latestOrder.status !== 'Cancelled' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2">
              {ORDER_STATUS_FLOW.map((step, idx) => {
                const done = idx <= latestStepIdx;
                const current = idx === latestStepIdx;
                return (
                  <div key={step} className="space-y-1.5">
                    <div
                      className={`h-2 rounded-full transition-colors ${
                        done
                          ? 'bg-blue-600 dark:bg-blue-500'
                          : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    />
                    <div className="flex items-start gap-1">
                      {done && (
                        <Check className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      )}
                      <span
                        className={`text-[11px] leading-tight ${
                          current
                            ? 'font-bold text-blue-700 dark:text-blue-300'
                            : done
                              ? 'font-medium text-slate-700 dark:text-slate-300'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {step}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Branch:{' '}
              <strong className="text-slate-900 dark:text-slate-200">
                {branches.find((b) => b.branchId === stats.latestOrder?.branchId)?.name || 'Main Branch'}
              </strong>{' '}
              · {stats.latestOrder.serviceName} ({stats.latestOrder.items.reduce((s, i) => s + i.quantity, 0)} pcs)
            </span>
            <span>
              Expected Pickup:{' '}
              <strong className="text-slate-900 dark:text-slate-200">
                {formatDateTime(stats.latestOrder.expectedDeliveryDate)}
              </strong>
            </span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              Balance: {formatMoney(stats.latestOrder.remainingBalance, currency)}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
            Ready to schedule your first Noh Laundry order?
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Choose your preferred branch, select clothing categories with automatic ETB pricing, and
            upload your payment receipt online.
          </p>
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Submit Your First Order
          </button>
        </div>
      )}

      {/* Notifications + Payment History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display font-semibold text-base">Order Notifications</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Open Inbox
            </button>
          </div>
          {myNotifications.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              You will receive instant alerts here when your payment is verified or clothes are ready for pickup.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {myNotifications.slice(0, 4).map((n) => (
                <div key={n.notificationId} className="px-6 py-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</p>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {n.createdAt?.toDate
                        ? formatDateTime(n.createdAt.toDate().toISOString())
                        : 'Just now'}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display font-semibold text-base">Payment &amp; Receipt History</h2>
            </div>
          </div>
          {myPayments.length === 0 && myReceipts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Uploaded receipts and approved payments will appear here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {myReceipts.slice(0, 5).map((r) => (
                <div key={r.receiptId} className="px-6 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      #{r.trackingNumber} · {r.method}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 font-mono">
                      Ref: {r.paymentReference}
                    </p>
                  </div>
                  <div className="text-right space-y-1">
                    <p className="font-mono font-semibold">{formatMoney(r.amount, r.currencyCode)}</p>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${getPaymentBadgeClasses(r.status)}`}
                    >
                      {r.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
