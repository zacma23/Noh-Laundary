import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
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
  CheckSquare,
  X,
  Layers,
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

const TERMINAL_STATUSES = new Set<string>(['Collected', 'Delivered / Collected', 'Cancelled']);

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
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<OrderStatus>('Washing');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkUpdating, setBulkUpdating] = useState(false);

  const selectAllRef = useRef<HTMLInputElement>(null);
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
        !TERMINAL_STATUSES.has(o.status)
    );
    const allActive = filteredOrders.filter((o) => !TERMINAL_STATUSES.has(o.status));
    const filteredQueue =
      stageFilter === 'all'
        ? allActive
        : allActive.filter((o) => o.status === stageFilter);

    return {
      todaysCount: todaysOrders.length,
      newCount: newOrders.length,
      processingCount: processingOrders.length,
      readyCount: readyOrders.length,
      assignedCount: assignedTasks.length,
      assignedQueue: assignedTasks.slice(0, 6),
      allActive,
      activeQueue: filteredQueue.slice(0, 25),
    };
  }, [filteredOrders, firebaseUser?.uid, todayStr, stageFilter]);

  // Keep selection clean if orders become terminal or leave active queue
  useEffect(() => {
    const activeIdSet = new Set(stats.allActive.map((o) => o.orderId));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (activeIdSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [stats.allActive]);

  const visibleIds = useMemo(
    () => stats.activeQueue.map((o) => o.orderId),
    [stats.activeQueue]
  );

  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someVisibleSelected =
    visibleIds.some((id) => selectedIds.has(id)) && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleSelectOrder = (orderId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setBulkNote('');
  };

  const dispatchStatusNotification = async (
    order: LaundryOrder,
    nextStatus: OrderStatus,
    willTriggerReady: boolean
  ) => {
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
  };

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

      await dispatchStatusNotification(order, nextStatus, willTriggerReady);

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

  const handleBulkUpdate = async () => {
    if (!firebaseUser || !userAccount || selectedIds.size === 0 || bulkUpdating) return;

    const selectedOrders = stats.allActive.filter((o) => selectedIds.has(o.orderId));
    const eligibleOrders = selectedOrders.filter(
      (o) => !TERMINAL_STATUSES.has(o.status) && o.status !== bulkStatus
    );

    if (eligibleOrders.length === 0) {
      pushToast(
        'info',
        `All selected orders are already in "${bulkStatus}" status.`
      );
      return;
    }

    setBulkUpdating(true);
    try {
      const nowIso = new Date().toISOString();
      const cleanNote = bulkNote.trim().slice(0, 160);
      const notifyQueue: { order: LaundryOrder; willTriggerReady: boolean }[] = [];

      // Commit atomically in chunks of up to 400 orders (well within Firestore's 500-op batch cap)
      const CHUNK_SIZE = 400;
      for (let i = 0; i < eligibleOrders.length; i += CHUNK_SIZE) {
        const chunk = eligibleOrders.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);

        for (const order of chunk) {
          const willTriggerReady =
            bulkStatus === 'Ready for Pickup' && !order.readyNotificationSent;
          const nextHistory = [
            ...order.statusHistory,
            {
              previousStatus: order.status,
              status: bulkStatus,
              timestamp: nowIso,
              updatedByUid: firebaseUser.uid,
              updatedByName: userAccount.fullName.slice(0, 120),
              note: cleanNote
                ? `Bulk update: ${cleanNote}`.slice(0, 200)
                : `Bulk updated from ${order.status} to ${bulkStatus}`,
            },
          ].slice(-25);

          batch.update(doc(db, 'orders', order.orderId), {
            status: bulkStatus,
            statusHistory: nextHistory,
            completedAt: bulkStatus === 'Ready for Pickup' ? nowIso : order.completedAt || '',
            collectedAt: bulkStatus === 'Collected' ? nowIso : order.collectedAt || '',
            readyNotificationSent: willTriggerReady ? true : Boolean(order.readyNotificationSent),
            updatedAt: serverTimestamp(),
          });

          notifyQueue.push({ order, willTriggerReady });
        }

        await batch.commit();
      }

      // Send customer notifications in parallel without failing the committed update
      await Promise.allSettled(
        notifyQueue.map(({ order, willTriggerReady }) =>
          dispatchStatusNotification(order, bulkStatus, willTriggerReady)
        )
      );

      const trackingPreview = eligibleOrders
        .slice(0, 8)
        .map((o) => `#${o.trackingNumber}`)
        .join(', ');
      const suffix =
        eligibleOrders.length > 8 ? ` +${eligibleOrders.length - 8} more` : '';

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Bulk Updated Order Statuses',
        entityType: 'order',
        entityId: eligibleOrders[0].orderId,
        details: `Bulk updated ${eligibleOrders.length} orders to ${bulkStatus}: ${trackingPreview}${suffix}${cleanNote ? ` (${cleanNote})` : ''}`.slice(
          0,
          580
        ),
        branchId: eligibleOrders[0].branchId,
      });

      const readyAlertsCount = notifyQueue.filter((n) => n.willTriggerReady).length;
      const skippedCount = selectedOrders.length - eligibleOrders.length;

      pushToast(
        'success',
        readyAlertsCount > 0
          ? `Updated ${eligibleOrders.length} order${eligibleOrders.length === 1 ? '' : 's'} to ${bulkStatus} (${readyAlertsCount} Ready-for-Pickup alert${readyAlertsCount === 1 ? '' : 's'} sent).`
          : `Updated ${eligibleOrders.length} order${eligibleOrders.length === 1 ? '' : 's'} to ${bulkStatus}${skippedCount > 0 ? ` (${skippedCount} already in stage)` : ''}.`
      );

      clearSelection();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'orders');
      pushToast('error', 'Bulk status update failed. Please try again.');
    } finally {
      setBulkUpdating(false);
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

  const activeStageOptions = ORDER_STATUS_FLOW.filter((st) => st !== 'Collected');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Employee Operations Desk
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Process assigned garments individually or bulk-update multiple orders across workflow stages.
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
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                Branch Processing Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select multiple orders to bulk-update statuses simultaneously or advance individually
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <select
                aria-label="Filter queue by stage"
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200"
              >
                <option value="all">All Active ({stats.allActive.length})</option>
                {activeStageOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                All Orders
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Bulk Update Action Bar */}
          {selectedIds.size > 0 && (
            <div className="px-5 py-3.5 bg-blue-50/90 dark:bg-blue-950/50 border-b border-blue-200 dark:border-blue-900 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-800 dark:text-blue-200">
                  <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>
                    Bulk Update: <span className="font-mono">{selectedIds.size}</span> order
                    {selectedIds.size === 1 ? '' : 's'} selected
                  </span>
                </div>
                <button
                  type="button"
                  disabled={bulkUpdating}
                  onClick={clearSelection}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear Selection
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <select
                  aria-label="Target status for bulk update"
                  value={bulkStatus}
                  disabled={bulkUpdating}
                  onChange={(e) => setBulkStatus(e.target.value as OrderStatus)}
                  className="px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-800 rounded-lg text-slate-800 dark:text-slate-100"
                >
                  {ORDER_STATUS_FLOW.map((st) => (
                    <option key={st} value={st}>
                      Move to: {st}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  maxLength={160}
                  disabled={bulkUpdating}
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  placeholder="Optional batch note (e.g., Washer #2 cycle complete)"
                  className="flex-1 px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
                />

                <button
                  type="button"
                  disabled={bulkUpdating}
                  onClick={() => void handleBulkUpdate()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {bulkUpdating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <CheckSquare className="w-3.5 h-3.5" />
                      Apply to {selectedIds.size} Order{selectedIds.size === 1 ? '' : 's'}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {stats.activeQueue.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {stageFilter === 'all'
                  ? 'No active orders in your branch queue right now.'
                  : `No active orders currently in "${stageFilter}".`}
              </p>
              {stageFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setStageFilter('all')}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Show all active orders
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onNewOrder}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Register a new laundry order
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="w-10 px-4 py-2.5 text-center">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        aria-label="Select all visible orders for bulk update"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        disabled={bulkUpdating}
                        className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </th>
                    <th className="text-left font-semibold px-3 py-2.5">Order #</th>
                    <th className="text-left font-semibold px-3 py-2.5">Customer &amp; Garments</th>
                    <th className="text-left font-semibold px-3 py-2.5">Stage</th>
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
                    const isSelected = selectedIds.has(order.orderId);
                    return (
                      <tr
                        key={order.orderId}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Select order #${order.trackingNumber}`}
                            checked={isSelected}
                            disabled={bulkUpdating}
                            onChange={() => toggleSelectOrder(order.orderId)}
                            className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-blue-700 dark:text-blue-400">
                          #{order.trackingNumber}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {order.customerName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {order.items.reduce((s, i) => s + i.quantity, 0)} pcs ·{' '}
                            {formatMoney(order.grandTotal, currency)} · Due{' '}
                            {formatDateTime(order.expectedDeliveryDate)}
                          </p>
                        </td>
                        <td className="px-3 py-3">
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
                                disabled={updatingId === order.orderId || bulkUpdating}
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
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              My Assigned Workload ({stats.assignedCount})
            </h2>
            {stats.assignedQueue.length > 0 && (
              <button
                type="button"
                disabled={bulkUpdating}
                onClick={() => {
                  setSelectedIds((prev) => {
                    const next = new Set(prev);
                    const allAssignedSelected = stats.assignedQueue.every((o) =>
                      next.has(o.orderId)
                    );
                    stats.assignedQueue.forEach((o) => {
                      if (allAssignedSelected) next.delete(o.orderId);
                      else next.add(o.orderId);
                    });
                    return next;
                  });
                }}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                {stats.assignedQueue.every((o) => selectedIds.has(o.orderId))
                  ? 'Unselect Mine'
                  : 'Select Mine'}
              </button>
            )}
          </div>
          {stats.assignedQueue.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No orders are currently assigned directly to you. Orders assigned by your Branch Admin
              will appear here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.assignedQueue.map((o) => {
                const isSelected = selectedIds.has(o.orderId);
                return (
                  <label
                    key={o.orderId}
                    className={`flex items-start gap-3 px-5 py-3.5 text-xs cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={bulkUpdating}
                      onChange={() => toggleSelectOrder(o.orderId)}
                      className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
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
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {o.customerName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {o.items.map((i) => `${i.quantity}× ${i.clothingTypeName}`).join(', ')}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

