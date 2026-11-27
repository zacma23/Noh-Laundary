import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  ClipboardList,
  Inbox,
  Loader2,
  PackageCheck,
  UserCheck,
  Users,
  Plus,
  Receipt,
  ArrowRight,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  createNotification,
  logActivity,
  sendReadyForPickupNotification,
} from '../../lib/bootstrap';
import {
  formatDateTime,
  formatMoney,
  getStatusColorClasses,
  toIsoDate,
} from '../../lib/helpers';
import { LaundryOrder, ORDER_STATUS_FLOW, OrderStatus } from '../../types';

interface StaffDashboardProps {
  onNewOrder: () => void;
  onNavigate: (tab: string) => void;
  onOpenReceipt: (order: LaundryOrder) => void;
}

export const StaffDashboard: React.FC<StaffDashboardProps> = ({
  onNewOrder,
  onNavigate,
  onOpenReceipt,
}) => {
  const {
    firebaseUser,
    userAccount,
    branches,
    filteredOrders,
    filteredCustomers,
    settings,
    pushToast,
  } = useApp();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const currency = settings?.currencyCode || 'ETB';
  const todayStr = toIsoDate(new Date());

  const stats = useMemo(() => {
    const todaysOrders = filteredOrders.filter((o) => o.registrationDate.startsWith(todayStr));
    const newOrders = filteredOrders.filter((o) =>
      ['Order Received', 'Payment Verified'].includes(o.status)
    );
    const processingOrders = filteredOrders.filter((o) =>
      ['Washing', 'Drying', 'Finished'].includes(o.status)
    );
    const readyOrders = filteredOrders.filter((o) => o.status === 'Ready for Pickup');
    const assignedTasks = filteredOrders.filter(
      (o) =>
        o.assignedStaffUid === firebaseUser?.uid &&
        !['Collected', 'Cancelled'].includes(o.status)
    );

    return {
      todaysCount: todaysOrders.length,
      newCount: newOrders.length,
      processingCount: processingOrders.length,
      readyCount: readyOrders.length,
      assignedCount: assignedTasks.length,
      assignedQueue: assignedTasks.slice(0, 6),
      activeQueue: filteredOrders
        .filter((o) => !['Collected', 'Cancelled'].includes(o.status))
        .slice(0, 8),
    };
  }, [filteredOrders, firebaseUser?.uid, todayStr]);

  const advanceOrderStage = async (order: LaundryOrder) => {
    if (!firebaseUser || !userAccount) return;
    const currentIdx = ORDER_STATUS_FLOW.indexOf(order.status);
    if (currentIdx < 0 || currentIdx >= ORDER_STATUS_FLOW.length - 1) return;
    const nextStatus: OrderStatus = ORDER_STATUS_FLOW[currentIdx + 1];

    setUpdatingId(order.orderId);
    try {
      const nowIso = new Date().toISOString();
      const willTriggerReady = nextStatus === 'Ready for Pickup' && !order.readyNotificationSent;

      const nextHistory = [
        ...order.statusHistory,
        {
          previousStatus: order.status,
          status: nextStatus,
          timestamp: nowIso,
          updatedByUid: firebaseUser.uid,
          updatedByName: userAccount.fullName.slice(0, 120),
          note: `Advanced from ${order.status} to ${nextStatus}`,
        },
      ].slice(-25);

      await updateDoc(doc(db, 'orders', order.orderId), {
        status: nextStatus,
        statusHistory: nextHistory,
        completedAt: nextStatus === 'Ready for Pickup' ? nowIso : order.completedAt || '',
        collectedAt: nextStatus === 'Collected' ? nowIso : order.collectedAt || '',
        readyNotificationSent: willTriggerReady ? true : Boolean(order.readyNotificationSent),
        updatedAt: serverTimestamp(),
      });

      const branch = branches.find((b) => b.branchId === order.branchId);

      if (willTriggerReady) {
        await sendReadyForPickupNotification({
          recipientUid: order.customerUid,
          customerId: order.customerId,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          branchId: order.branchId,
          branchName: branch?.name || 'Main Branch',
          branchPhone: branch?.phone || settings?.phone || '+251 11 662 4890',
          orderId: order.orderId,
          trackingNumber: order.trackingNumber,
        });
      } else if (nextStatus === 'Washing') {
        await createNotification({
          recipientUid: order.customerUid,
          customerId: order.customerId,
          customerPhone: order.customerPhone,
          branchId: order.branchId,
          orderId: order.orderId,
          trackingNumber: order.trackingNumber,
          eventType: 'washing_started',
          title: `Washing Started — #${order.trackingNumber}`,
          message: `Your garments for order #${order.trackingNumber} at Noh Laundry – ${branch?.name || 'our branch'} are now being washed.`,
        });
      } else if (nextStatus === 'Collected') {
        await createNotification({
          recipientUid: order.customerUid,
          customerId: order.customerId,
          customerPhone: order.customerPhone,
          branchId: order.branchId,
          orderId: order.orderId,
          trackingNumber: order.trackingNumber,
          eventType: 'delivery_confirmed',
          title: `Order Collected — #${order.trackingNumber}`,
          message: `Order #${order.trackingNumber} has been marked collected. Thank you for choosing Noh Laundry!`,
        });
      }

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Updated Order Status',
        entityType: 'order',
        entityId: order.orderId,
        details: `Order #${order.trackingNumber}: ${order.status} → ${nextStatus}`,
        branchId: order.branchId,
      });

      pushToast(
        'success',
        willTriggerReady
          ? `Order #${order.trackingNumber} marked Ready for Pickup & SMS/in-app alert sent!`
          : `Order #${order.trackingNumber} moved to ${nextStatus}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
      pushToast('error', 'Could not update order status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const cards = [
    { label: "Today's Orders", value: stats.todaysCount, icon: ClipboardList, color: 'text-blue-600 dark:text-blue-400' },
    { label: 'Queued / Verified', value: stats.newCount, icon: Inbox, color: 'text-sky-600 dark:text-sky-400' },
    { label: 'Wash / Dry / Finish', value: stats.processingCount, icon: Loader2, color: 'text-indigo-600 dark:text-indigo-400' },
    { label: 'Ready for Pickup', value: stats.readyCount, icon: PackageCheck, color: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Assigned to Me', value: stats.assignedCount, icon: UserCheck, color: 'text-amber-600 dark:text-amber-400' },
    { label: 'Branch Customers', value: filteredCustomers.length, icon: Users, color: 'text-slate-600 dark:text-slate-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Employee Operations Desk
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Process assigned garments through Washing, Drying, Finished, and Ready for Pickup.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Register Customer
          </button>
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Receive Clothes
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {c.label}
                </span>
                <Icon className={`w-4 h-4 ${c.color}`} />
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {c.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Active Queue + Assigned Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                Branch Processing Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Advance active orders through the 8-stage Noh Laundry workflow
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              All Orders
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {stats.activeQueue.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No active orders in your branch queue right now.
              </p>
              <button
                type="button"
                onClick={onNewOrder}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Register a new laundry order
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-left font-semibold px-4 py-2.5">Order #</th>
                    <th className="text-left font-semibold px-4 py-2.5">Customer &amp; Garments</th>
                    <th className="text-left font-semibold px-4 py-2.5">Stage</th>
                    <th className="text-right font-semibold px-4 py-2.5">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {stats.activeQueue.map((order) => {
                    const idx = ORDER_STATUS_FLOW.indexOf(order.status);
                    const nextStage =
                      idx >= 0 && idx < ORDER_STATUS_FLOW.length - 1
                        ? ORDER_STATUS_FLOW[idx + 1]
                        : null;
                    return (
                      <tr
                        key={order.orderId}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-blue-700 dark:text-blue-400">
                          #{order.trackingNumber}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {order.customerName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {order.items.reduce((s, i) => s + i.quantity, 0)} pcs ·{' '}
                            {formatMoney(order.grandTotal, currency)} · Due{' '}
                            {formatDateTime(order.expectedDeliveryDate)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusColorClasses(order.status)}`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {nextStage && (
                              <button
                                type="button"
                                disabled={updatingId === order.orderId}
                                onClick={() => void advanceOrderStage(order)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md cursor-pointer"
                              >
                                {nextStage}
                                <ChevronRight className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(order)}
                              className="p-1.5 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                              title="Print receipt"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* My Assigned Workload */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              My Assigned Workload ({stats.assignedCount})
            </h2>
          </div>
          {stats.assignedQueue.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No orders are currently assigned directly to you. Orders assigned by your Branch Admin
              will appear here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.assignedQueue.map((o) => (
                <div key={o.orderId} className="px-5 py-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                      #{o.trackingNumber}
                    </span>
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-semibold ${getStatusColorClasses(o.status)}`}
                    >
                      {o.status}
                    </span>
                  </div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{o.customerName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {o.items.map((i) => `${i.quantity}× ${i.clothingTypeName}`).join(', ')}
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
