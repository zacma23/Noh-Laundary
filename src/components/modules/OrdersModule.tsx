import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Search,
  Plus,
  Receipt,
  Download,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  CheckCircle2,
  Star,
  ArrowRight,
  Clock,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  createNotification,
  logActivity,
  sendReadyForPickupNotification,
} from '../../lib/bootstrap';
import {
  exportOrdersToExcel,
  exportOrdersToPDF,
  formatDateTime,
  formatMoney,
  generateId,
  getPaymentBadgeClasses,
  getStatusColorClasses,
} from '../../lib/helpers';
import {
  ALL_ORDER_STATUSES,
  LaundryOrder,
  ORDER_STATUS_FLOW,
  OrderStatus,
} from '../../types';

interface OrdersModuleProps {
  onNewOrder: () => void;
  onOpenReceipt: (order: LaundryOrder) => void;
  onUploadReceipt: (order: LaundryOrder) => void;
  initialOrderId?: string | null;
  onClearInitialOrder?: () => void;
}

const PAGE_SIZE = 10;

export const OrdersModule: React.FC<OrdersModuleProps> = ({
  onNewOrder,
  onOpenReceipt,
  onUploadReceipt,
  initialOrderId,
  onClearInitialOrder,
}) => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    isBranchAdmin,
    isEmployee,
    activePortal,
    branches,
    staffList,
    filteredOrders,
    orders,
    feedbackList,
    settings,
    pushToast,
  } = useApp();

  const isCustomerView = activePortal === 'customer' || (!isSuperAdmin && !isBranchAdmin && !isEmployee);
  const canUpdateStatus = (isSuperAdmin || isBranchAdmin || isEmployee) && activePortal !== 'customer';
  const canAssignEmployee = (isSuperAdmin || isBranchAdmin) && activePortal !== 'customer';
  const currency = settings?.currencyCode || 'ETB';

  const sourceOrders = useMemo(() => {
    if (activePortal === 'customer') {
      return orders.filter((o) => o.customerUid === firebaseUser?.uid);
    }
    return filteredOrders;
  }, [activePortal, orders, filteredOrders, firebaseUser?.uid]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [selectedOrder, setSelectedOrder] = useState<LaundryOrder | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialOrderId) return;
    const found = sourceOrders.find((o) => o.orderId === initialOrderId);
    if (found) {
      setSelectedOrder(found);
      onClearInitialOrder?.();
    }
  }, [initialOrderId, sourceOrders, onClearInitialOrder]);

  // Feedback modal state for customers
  const [feedbackOrder, setFeedbackOrder] = useState<LaundryOrder | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const matchedOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceOrders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      const regDate = o.registrationDate.slice(0, 10);
      if (dateFrom && regDate < dateFrom) return false;
      if (dateTo && regDate > dateTo) return false;
      if (!q) return true;
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.trackingNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [sourceOrders, search, statusFilter, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(matchedOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = matchedOrders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const reviewedOrderIds = useMemo(
    () => new Set(feedbackList.map((f) => f.orderId)),
    [feedbackList]
  );

  const handleAssignEmployee = async (order: LaundryOrder, staffId: string) => {
    if (!firebaseUser || !userAccount || !canAssignEmployee) return;
    const member = staffList.find((s) => s.staffId === staffId);
    const nextUid = member?.uid || (staffId ? staffId : '');
    const nextName = member?.fullName || '';

    setUpdatingId(order.orderId);
    try {
      await updateDoc(doc(db, 'orders', order.orderId), {
        assignedStaffUid: nextUid.slice(0, 128),
        assignedStaffName: nextName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Assigned Employee to Order',
        entityType: 'order',
        entityId: order.orderId,
        details: `#${order.trackingNumber} assigned to ${nextName || 'Unassigned'}`,
        branchId: order.branchId,
      });
      if (selectedOrder?.orderId === order.orderId) {
        setSelectedOrder({ ...order, assignedStaffUid: nextUid, assignedStaffName: nextName });
      }
      pushToast('success', nextName ? `Assigned to ${nextName}.` : 'Assignment cleared.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleStatusUpdate = async (order: LaundryOrder, nextStatus: OrderStatus, note = '') => {
    if (!firebaseUser || !userAccount) return;
    if (order.status === nextStatus) return;

    setUpdatingId(order.orderId);
    try {
      const nowIso = new Date().toISOString();
      const willSendReadyAlert = nextStatus === 'Ready for Pickup' && !order.readyNotificationSent;

      const updatedHistory = [
        ...order.statusHistory,
        {
          previousStatus: order.status,
          status: nextStatus,
          timestamp: nowIso,
          updatedByUid: firebaseUser.uid,
          updatedByName: userAccount.fullName.slice(0, 120),
          note: note.trim().slice(0, 200) || `Status changed: ${order.status} → ${nextStatus}`,
        },
      ].slice(-25);

      const updateData: Record<string, unknown> = {
        status: nextStatus,
        statusHistory: updatedHistory,
        readyNotificationSent: willSendReadyAlert ? true : Boolean(order.readyNotificationSent),
        updatedAt: serverTimestamp(),
      };

      if (!order.assignedStaffUid && isEmployee) {
        updateData.assignedStaffUid = firebaseUser.uid;
        updateData.assignedStaffName = userAccount.fullName.slice(0, 120);
      }

      if (nextStatus === 'Ready for Pickup') {
        updateData.completedAt = nowIso;
      }
      if (nextStatus === 'Collected') {
        updateData.collectedAt = nowIso;
        if (!order.completedAt) updateData.completedAt = nowIso;
      }

      await updateDoc(doc(db, 'orders', order.orderId), updateData);

      const branch = branches.find((b) => b.branchId === order.branchId);
      const branchName = branch?.name || 'Main Branch';
      const branchPhone = branch?.phone || settings?.phone || '+251 11 662 4890';

      // Automated deduplicated Ready-for-Pickup SMS & in-app notification
      if (willSendReadyAlert) {
        await sendReadyForPickupNotification({
          recipientUid: order.customerUid,
          customerId: order.customerId,
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          branchId: order.branchId,
          branchName,
          branchPhone,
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
          message: `Your garments for order #${order.trackingNumber} at Noh Laundry – ${branchName} are now being washed.`,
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
          message: `Order #${order.trackingNumber} has been collected. Thank you for choosing Noh Laundry!`,
        });
      }

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Updated Order Status',
        entityType: 'order',
        entityId: order.orderId,
        details: `#${order.trackingNumber}: ${order.status} → ${nextStatus}`,
        branchId: order.branchId,
      });

      if (selectedOrder?.orderId === order.orderId) {
        setSelectedOrder({
          ...order,
          status: nextStatus,
          statusHistory: updatedHistory,
          readyNotificationSent: willSendReadyAlert ? true : Boolean(order.readyNotificationSent),
        });
      }
      setStatusNote('');
      pushToast(
        'success',
        willSendReadyAlert
          ? `Order #${order.trackingNumber} is Ready for Pickup! Automated SMS & in-app alert dispatched.`
          : `Order #${order.trackingNumber} updated to "${nextStatus}".`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCustomerConfirm = async (order: LaundryOrder) => {
    if (!firebaseUser || !userAccount) return;
    setUpdatingId(order.orderId);
    try {
      await updateDoc(doc(db, 'orders', order.orderId), {
        customerConfirmed: true,
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Customer Confirmed Collection',
        entityType: 'order',
        entityId: order.orderId,
        details: `Customer confirmed receipt of order #${order.trackingNumber}.`,
        branchId: order.branchId,
      });
      pushToast('success', 'Thank you for confirming your order pickup.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCustomerCancel = async (order: LaundryOrder) => {
    if (!firebaseUser || !userAccount) return;
    setUpdatingId(order.orderId);
    try {
      const nowIso = new Date().toISOString();
      const updatedHistory = [
        ...order.statusHistory,
        {
          previousStatus: order.status,
          status: 'Cancelled' as const,
          timestamp: nowIso,
          updatedByUid: firebaseUser.uid,
          updatedByName: userAccount.fullName.slice(0, 120),
          note: 'Cancelled by customer prior to washing',
        },
      ].slice(-25);

      await updateDoc(doc(db, 'orders', order.orderId), {
        status: 'Cancelled',
        statusHistory: updatedHistory,
        updatedAt: serverTimestamp(),
      });
      pushToast('info', `Order #${order.trackingNumber} cancelled.`);
      setSelectedOrder(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackOrder || !firebaseUser || !userAccount) return;
    setSubmittingFeedback(true);
    try {
      const feedbackId = generateId('FBK');
      await setDoc(doc(db, 'feedback', feedbackId), {
        feedbackId,
        orderId: feedbackOrder.orderId,
        customerId: feedbackOrder.customerId,
        customerUid: firebaseUser.uid,
        customerName: userAccount.fullName.slice(0, 120),
        rating,
        comment: comment.trim().slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      pushToast('success', 'Your rating and feedback have been saved.');
      setFeedbackOrder(null);
      setComment('');
      setRating(5);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'feedback');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const assignableEmployeesForSelected = useMemo(() => {
    if (!selectedOrder) return [];
    return staffList.filter(
      (s) => s.branchId === selectedOrder.branchId && s.status === 'active'
    );
  }, [staffList, selectedOrder]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {isCustomerView ? 'My Noh Laundry Orders' : 'Laundry Order Management'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track orders across all 8 stages, assign branch employees, upload receipts, and print QR invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCustomerView && (
            <>
              <button
                type="button"
                onClick={() => exportOrdersToExcel(matchedOrders, 'noh-laundry-orders.xlsx', branches)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => exportOrdersToPDF(matchedOrders, settings, 'Laundry Orders Report', branches)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Order
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by customer name, phone, order ID, or order #..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses ({sourceOrders.length})</option>
            {ALL_ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <input
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="md:col-span-2">
          <input
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {paginated.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No matching laundry orders found.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adjust your filters or place a new Noh Laundry order.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Order # / Branch</th>
                  <th className="text-left font-semibold px-4 py-3">Customer</th>
                  <th className="text-left font-semibold px-4 py-3">Service &amp; Assignee</th>
                  <th className="text-left font-semibold px-4 py-3">Processing Stage</th>
                  <th className="text-right font-semibold px-4 py-3">Total / Balance</th>
                  <th className="text-left font-semibold px-4 py-3">Payment</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginated.map((order) => {
                  const idxInFlow = ORDER_STATUS_FLOW.indexOf(order.status);
                  const nextStep =
                    idxInFlow >= 0 && idxInFlow < ORDER_STATUS_FLOW.length - 1
                      ? ORDER_STATUS_FLOW[idxInFlow + 1]
                      : null;
                  const isTerminal = order.status === 'Collected' || order.status === 'Cancelled';
                  const canAdvance = canUpdateStatus && (!isTerminal || isSuperAdmin || isBranchAdmin);
                  const branchName =
                    branches.find((b) => b.branchId === order.branchId)?.name || order.branchId;
                  const canCustomerUpload =
                    order.customerUid === firebaseUser?.uid &&
                    order.status !== 'Cancelled' &&
                    order.remainingBalance > 0 &&
                    ['Unpaid', 'Rejected', 'Partially Paid'].includes(order.paymentStatus);

                  return (
                    <tr
                      key={order.orderId}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                          #{order.trackingNumber}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                          {branchName}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {order.customerName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {order.customerPhone}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {order.serviceName} ({order.items.reduce((s, i) => s + i.quantity, 0)} pcs)
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {order.assignedStaffName
                            ? `Assigned: ${order.assignedStaffName}`
                            : 'Unassigned'}
                        </p>
                      </td>
                      <td className="px-4 py-3 space-y-1.5">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusColorClasses(order.status)}`}
                        >
                          {order.status}
                        </span>
                        {canAdvance && nextStep && (
                          <div>
                            <button
                              type="button"
                              disabled={updatingId === order.orderId}
                              onClick={() => void handleStatusUpdate(order, nextStep)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
                            >
                              Next: {nextStep}
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatMoney(order.grandTotal, order.currencyCode || currency)}
                        </p>
                        {order.remainingBalance > 0 && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400">
                            Due: {formatMoney(order.remainingBalance, order.currencyCode || currency)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getPaymentBadgeClasses(order.paymentStatus)}`}
                        >
                          {order.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canCustomerUpload && (
                            <button
                              type="button"
                              onClick={() => onUploadReceipt(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                              title="Upload Payment Receipt"
                            >
                              <Upload className="w-3 h-3" />
                              Pay Receipt
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="View Details & Assign"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(order)}
                            className="p-1.5 rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
                            title="Receipt & QR Code"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                          {isCustomerView &&
                            order.status === 'Collected' &&
                            !reviewedOrderIds.has(order.orderId) && (
                              <button
                                type="button"
                                onClick={() => setFeedbackOrder(order)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-md cursor-pointer"
                              >
                                <Star className="w-3 h-3" />
                                Rate
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
          <span>
            Showing {matchedOrders.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, matchedOrders.length)} of {matchedOrders.length} orders
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono px-2">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Order Detail, Employee Assignment & 8-Stage Status Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl my-6 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100 font-mono">
                  #{selectedOrder.trackingNumber}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedOrder.customerName} · {selectedOrder.customerPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto text-xs">
              {/* Employee Assignment (Super Admin & Branch Admin) */}
              {canAssignEmployee && (
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        Assigned Employee
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Current: {selectedOrder.assignedStaffName || 'Unassigned'}
                      </p>
                    </div>
                  </div>
                  <select
                    value={
                      assignableEmployeesForSelected.find(
                        (s) =>
                          (s.uid && s.uid === selectedOrder.assignedStaffUid) ||
                          s.staffId === selectedOrder.assignedStaffUid
                      )?.staffId || ''
                    }
                    onChange={(e) => void handleAssignEmployee(selectedOrder, e.target.value)}
                    disabled={updatingId === selectedOrder.orderId}
                    className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="">— Unassigned —</option>
                    {assignableEmployeesForSelected.map((emp) => (
                      <option key={emp.staffId} value={emp.staffId}>
                        {emp.fullName} ({emp.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Status Transition Panel */}
              {canUpdateStatus &&
                (!(selectedOrder.status === 'Collected' || selectedOrder.status === 'Cancelled') ||
                  isSuperAdmin ||
                  isBranchAdmin) && (
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Update Processing Stage
                    </p>
                    <input
                      type="text"
                      maxLength={200}
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="Optional operator note (e.g., Stain treated, steam pressed & bagged)..."
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_ORDER_STATUSES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={updatingId === selectedOrder.orderId || selectedOrder.status === st}
                          onClick={() => void handleStatusUpdate(selectedOrder, st, statusNote)}
                          className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                            selectedOrder.status === st
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    {selectedOrder.readyNotificationSent && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        Ready-for-Pickup SMS &amp; in-app notification already sent (duplicate alerts prevented).
                      </p>
                    )}
                  </div>
                )}

              {/* Customer self actions */}
              {selectedOrder.customerUid === firebaseUser?.uid && (
                <div className="flex flex-wrap items-center gap-2">
                  {selectedOrder.remainingBalance > 0 &&
                    ['Unpaid', 'Rejected', 'Partially Paid'].includes(selectedOrder.paymentStatus) &&
                    selectedOrder.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOrder(null);
                          onUploadReceipt(selectedOrder);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Payment Receipt
                      </button>
                    )}
                  {(selectedOrder.status === 'Ready for Pickup' ||
                    selectedOrder.status === 'Collected') &&
                    !selectedOrder.customerConfirmed && (
                      <button
                        type="button"
                        onClick={() => void handleCustomerConfirm(selectedOrder)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Confirm Garments Collected
                      </button>
                    )}
                  {['Order Received', 'Payment Pending'].includes(selectedOrder.status) && (
                    <button
                      type="button"
                      onClick={() => void handleCustomerCancel(selectedOrder)}
                      className="px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg cursor-pointer"
                    >
                      Cancel Order
                    </button>
                  )}
                </div>
              )}

              {/* Items Snapshot */}
              <div className="space-y-2">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Locked Item Price Snapshots
                </p>
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/70">
                      <tr>
                        <th className="text-left px-3 py-2">Clothing Category</th>
                        <th className="text-right px-3 py-2">Qty</th>
                        <th className="text-right px-3 py-2">Unit Snapshot</th>
                        <th className="text-right px-3 py-2">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedOrder.items.map((it, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-medium">{it.clothingTypeName}</td>
                          <td className="px-3 py-2 text-right font-mono">{it.quantity}</td>
                          <td className="px-3 py-2 text-right font-mono">
                            {formatMoney(it.unitPrice, selectedOrder.currencyCode)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">
                            {formatMoney(it.lineTotal, selectedOrder.currencyCode)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Status Timeline Audit */}
              <div className="space-y-2.5">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  Processing Status History
                </p>
                <div className="space-y-2.5">
                  {selectedOrder.statusHistory.map((h, i) => (
                    <div
                      key={i}
                      className="flex items-start justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {h.previousStatus ? `${h.previousStatus} → ${h.status}` : h.status}
                        </p>
                        <p className="text-slate-600 dark:text-slate-400">
                          {h.note || 'Status recorded'} · by {h.updatedByName}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        <Clock className="w-3 h-3" />
                        {formatDateTime(h.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Customer Feedback Rating Modal */}
      {feedbackOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                Rate Order #{feedbackOrder.trackingNumber}
              </h3>
              <button
                type="button"
                onClick={() => setFeedbackOrder(null)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitFeedback} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Service Quality Rating
                </label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      className={`p-2 rounded-lg border cursor-pointer ${
                        star <= rating
                          ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-500'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400'
                      }`}
                    >
                      <Star className="w-5 h-5 fill-current" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Comments
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share how Noh Laundry cared for your garments..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFeedbackOrder(null)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingFeedback}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  {submittingFeedback ? 'Submitting...' : 'Submit Rating'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
