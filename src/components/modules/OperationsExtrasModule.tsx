import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Package,
  Bell,
  Star,
  History,
  Plus,
  Minus,
  Trash2,
  X,
  CheckCheck,
  AlertTriangle,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { formatDateTime, formatMoney, generateId } from '../../lib/helpers';
import { InventoryItem } from '../../types';

interface OperationsExtrasModuleProps {
  initialTab?: 'inventory' | 'notifications' | 'feedback' | 'logs';
}

export const OperationsExtrasModule: React.FC<OperationsExtrasModuleProps> = ({
  initialTab = 'inventory',
}) => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    isBranchAdmin,
    isAdmin,
    isStaff,
    activePortal,
    filteredInventory,
    notifications,
    feedbackList,
    activityLogs,
    branches,
    settings,
    selectedBranchId,
    pushToast,
  } = useApp();

  const isCustomerView = activePortal === 'customer' || (!isAdmin && !isStaff);
  const canManageInventory = isSuperAdmin || isBranchAdmin;
  const currency = settings?.currencyCode || 'ETB';
  const [subTab, setSubTab] = useState<'inventory' | 'notifications' | 'feedback' | 'logs'>(
    isCustomerView ? 'notifications' : initialTab
  );

  // Add inventory modal
  const [showInvModal, setShowInvModal] = useState(false);
  const [invName, setInvName] = useState('');
  const [invCategory, setInvCategory] = useState('Detergent');
  const [invBranchId, setInvBranchId] = useState(
    isBranchAdmin && userAccount?.branchId
      ? userAccount.branchId
      : selectedBranchId !== 'all'
        ? selectedBranchId
        : branches[0]?.branchId || 'branch_main'
  );
  const [invQty, setInvQty] = useState(10);
  const [invUnit, setInvUnit] = useState('Bottles');
  const [invReorder, setInvReorder] = useState(5);
  const [invCost, setInvCost] = useState(500);
  const [savingInv, setSavingInv] = useState(false);

  const [logSearch, setLogSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | 'sms' | 'in_app'>('all');

  const branchNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of branches) map[b.branchId] = b.name;
    return map;
  }, [branches]);

  const visibleNotifications = useMemo(() => {
    let base = isCustomerView
      ? notifications.filter((n) => n.recipientUid === firebaseUser?.uid)
      : notifications;
    if (channelFilter !== 'all') {
      base = base.filter((n) => n.channel === channelFilter);
    }
    return base;
  }, [notifications, isCustomerView, firebaseUser?.uid, channelFilter]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return activityLogs;
    return activityLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
    );
  }, [activityLogs, logSearch]);

  const avgRating = useMemo(() => {
    if (feedbackList.length === 0) return 0;
    return feedbackList.reduce((s, f) => s + f.rating, 0) / feedbackList.length;
  }, [feedbackList]);

  const adjustStock = async (item: InventoryItem, delta: number) => {
    if (!userAccount) return;
    const nextQty = Math.max(0, item.quantity + delta);
    try {
      await updateDoc(doc(db, 'inventory', item.itemId), {
        quantity: nextQty,
        lastRestockedAt:
          delta > 0 ? new Date().toISOString().slice(0, 10) : item.lastRestockedAt || '',
        updatedByName: userAccount.fullName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventory/${item.itemId}`);
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userAccount || !canManageInventory) return;
    setSavingInv(true);
    try {
      const itemId = generateId('INV');
      const lockedBranchId =
        isBranchAdmin && userAccount.branchId
          ? userAccount.branchId
          : invBranchId || (selectedBranchId !== 'all' ? selectedBranchId : branches[0]?.branchId || 'branch_main');

      await setDoc(doc(db, 'inventory', itemId), {
        itemId,
        branchId: lockedBranchId,
        name: invName.trim().slice(0, 120),
        category: invCategory,
        quantity: Math.max(0, Number(invQty) || 0),
        unit: invUnit.trim().slice(0, 32),
        reorderLevel: Math.max(0, Number(invReorder) || 0),
        unitCost: Math.max(0, Number(invCost) || 0),
        lastRestockedAt: new Date().toISOString().slice(0, 10),
        updatedByName: userAccount.fullName.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      pushToast('success', `${invName} added to supply inventory.`);
      setShowInvModal(false);
      setInvName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'inventory');
    } finally {
      setSavingInv(false);
    }
  };

  const handleDeleteInventory = async (itemId: string) => {
    try {
      await deleteDoc(doc(db, 'inventory', itemId));
      pushToast('info', 'Inventory item removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `inventory/${itemId}`);
    }
  };

  const markNotificationRead = async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), {
        isRead: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {isCustomerView
              ? 'Notifications & Service Reviews'
              : 'Supplies, SMS Alerts, Reviews & Audit Logs'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isCustomerView
              ? 'Real-time in-app and SMS notifications for payment verification and Ready for Pickup alerts.'
              : 'Monitor branch laundry supplies, automated SMS & in-app customer alerts, reviews, and system logs.'}
          </p>
        </div>
        {!isCustomerView && canManageInventory && subTab === 'inventory' && (
          <button
            type="button"
            onClick={() => {
              setInvBranchId(
                isBranchAdmin && userAccount?.branchId
                  ? userAccount.branchId
                  : selectedBranchId !== 'all'
                    ? selectedBranchId
                    : branches[0]?.branchId || 'branch_main'
              );
              setShowInvModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Supply Item
          </button>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
        {!isCustomerView && (
          <button
            type="button"
            onClick={() => setSubTab('inventory')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
              subTab === 'inventory'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Supplies ({filteredInventory.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSubTab('notifications')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
            subTab === 'notifications'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          Notifications ({visibleNotifications.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('feedback')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
            subTab === 'feedback'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          Reviews ({feedbackList.length})
        </button>
        {isSuperAdmin && !isCustomerView && (
          <button
            type="button"
            onClick={() => setSubTab('logs')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
              subTab === 'logs'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Activity Logs ({activityLogs.length})
          </button>
        )}
      </div>

      {/* INVENTORY */}
      {subTab === 'inventory' && !isCustomerView && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Supply Item</th>
                  <th className="text-left font-semibold px-4 py-3">Branch</th>
                  <th className="text-left font-semibold px-4 py-3">Category</th>
                  <th className="text-right font-semibold px-4 py-3">In Stock</th>
                  <th className="text-right font-semibold px-4 py-3">Reorder Level</th>
                  <th className="text-right font-semibold px-4 py-3">Unit Cost</th>
                  <th className="text-right font-semibold px-4 py-3">Adjust Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No supply items registered for this branch scope yet.
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((item) => {
                    const low = item.quantity <= item.reorderLevel;
                    return (
                      <tr key={item.itemId}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {item.name}
                          </p>
                          {low && (
                            <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                              <AlertTriangle className="w-3 h-3" />
                              Low stock — reorder soon
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                          {branchNameMap[item.branchId] || item.branchId}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                          {item.category}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                          {item.reorderLevel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatMoney(item.unitCost, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void adjustStock(item, -1)}
                              className="p-1.5 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                              title="Use 1"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void adjustStock(item, 1)}
                              className="p-1.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                              title="Restock +1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            {canManageInventory && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteInventory(item.itemId)}
                                className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                                title="Delete supply item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* NOTIFICATIONS */}
      {subTab === 'notifications' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Channel Filter
            </span>
            <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md">
              {(['all', 'sms', 'in_app'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm cursor-pointer ${
                    channelFilter === ch
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {ch === 'all' ? 'All' : ch === 'sms' ? 'SMS' : 'In-App'}
                </button>
              ))}
            </div>
          </div>

          {visibleNotifications.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No notifications recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleNotifications.map((n) => (
                <div
                  key={n.notificationId}
                  className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    !n.isRead ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                  }`}
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold uppercase rounded-sm ${
                          n.channel === 'sms'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        {n.channel === 'sms' ? (
                          <MessageSquare className="w-3 h-3" />
                        ) : (
                          <Bell className="w-3 h-3" />
                        )}
                        {n.channel === 'sms' ? 'SMS' : 'In-App'}
                      </span>
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</p>
                      <span className="text-[11px] font-mono text-slate-500">
                        · {n.trackingNumber}
                        {n.customerPhone ? ` · ${n.customerPhone}` : ''} · {n.deliveryStatus}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{n.message}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] font-mono text-slate-500">
                      {n.createdAt?.toDate
                        ? formatDateTime(n.createdAt.toDate().toISOString())
                        : 'Just now'}
                    </span>
                    {!n.isRead && (n.recipientUid === firebaseUser?.uid || isAdmin) && (
                      <button
                        type="button"
                        onClick={() => void markNotificationRead(n.notificationId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 rounded-md cursor-pointer"
                      >
                        <CheckCheck className="w-3 h-3" />
                        Mark Read
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* FEEDBACK */}
      {subTab === 'feedback' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500">Average Noh Laundry Rating</p>
              <p className="font-mono text-2xl font-bold mt-0.5">
                {avgRating > 0 ? `${avgRating.toFixed(1)} / 5.0` : 'No ratings yet'}
              </p>
            </div>
            <span className="text-xs text-slate-500">{feedbackList.length} verified reviews</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {feedbackList.map((f) => (
              <div
                key={f.feedbackId}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {f.customerName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">Order: {f.orderId}</p>
                  </div>
                  <div className="flex items-center gap-0.5 text-amber-500">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`w-3.5 h-3.5 ${i < f.rating ? 'fill-current' : 'text-slate-300 dark:text-slate-700'}`}
                      />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {f.comment || 'No written comment.'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ACTIVITY LOGS */}
      {subTab === 'logs' && isSuperAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800">
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter audit logs by actor, action, or details..."
              className="w-full max-w-md px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {filteredLogs.map((log) => (
              <div
                key={log.logId}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {log.action}{' '}
                    <span className="font-normal text-slate-500">
                      · {log.actorName} ({log.actorRole}) · {log.entityType}/{log.entityId}
                    </span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">{log.details}</p>
                </div>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">
                  {log.createdAt?.toDate
                    ? formatDateTime(log.createdAt.toDate().toISOString())
                    : 'Just now'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Supply Item Modal */}
      {showInvModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Add Laundry Supply</h3>
              <button
                type="button"
                onClick={() => setShowInvModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddInventory} className="p-6 space-y-4">
              {isSuperAdmin && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Branch *</label>
                  <select
                    value={invBranchId}
                    onChange={(e) => setInvBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Item Name *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={invName}
                  onChange={(e) => setInvName(e.target.value)}
                  placeholder="Heavy-Duty Oxygen Bleach (5L)"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Category</label>
                  <select
                    value={invCategory}
                    onChange={(e) => setInvCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="Detergent">Detergent</option>
                    <option value="Fabric Softener">Fabric Softener</option>
                    <option value="Stain Remover">Stain Remover</option>
                    <option value="Hangers">Hangers</option>
                    <option value="Garment Bags">Garment Bags</option>
                    <option value="Tags & Labels">Tags &amp; Labels</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Unit</label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={invUnit}
                    onChange={(e) => setInvUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Qty</label>
                  <input
                    type="number"
                    min={0}
                    value={invQty}
                    onChange={(e) => setInvQty(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Reorder At</label>
                  <input
                    type="number"
                    min={0}
                    value={invReorder}
                    onChange={(e) => setInvReorder(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Unit Cost</label>
                  <input
                    type="number"
                    min={0}
                    value={invCost}
                    onChange={(e) => setInvCost(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInvModal(false)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingInv}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  {savingInv ? 'Saving...' : 'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
