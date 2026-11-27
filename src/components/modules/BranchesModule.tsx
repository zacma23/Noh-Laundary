import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Building2,
  Plus,
  Edit3,
  Trash2,
  Power,
  X,
  Phone,
  Mail,
  MapPin,
  Clock,
  Users,
  ShoppingBag,
  UserCog,
  Wallet,
  Download,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { logActivity } from '../../lib/bootstrap';
import {
  exportBranchPerformanceReport,
  formatMoney,
  formatMoneyShort,
  generateId,
  round2,
} from '../../lib/helpers';
import { Branch } from '../../types';

export const BranchesModule: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    branches,
    customers,
    orders,
    payments,
    staffList,
    settings,
    theme,
    pushToast,
  } = useApp();

  const currency = settings?.currencyCode || 'ETB';
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Branch | null>(null);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [description, setDescription] = useState('');
  const [operatingHours, setOperatingHours] = useState('');
  const [managerName, setManagerName] = useState('');
  const [saving, setSaving] = useState(false);

  const branchMetrics = useMemo(() => {
    return branches.map((b) => {
      const bCustomers = customers.filter((c) => c.branchId === b.branchId);
      const bEmployees = staffList.filter((s) => s.branchId === b.branchId && s.status === 'active');
      const bOrders = orders.filter((o) => o.branchId === b.branchId);
      const bRevenue = round2(
        payments
          .filter((p) => p.branchId === b.branchId)
          .reduce((sum, p) => (p.type === 'payment' ? sum + p.amount : sum - p.amount), 0)
      );
      const bPending = round2(
        bOrders
          .filter((o) => o.status !== 'Cancelled')
          .reduce((sum, o) => sum + (o.remainingBalance || 0), 0)
      );
      return {
        branch: b,
        customersCount: bCustomers.length,
        employeesCount: bEmployees.length,
        ordersCount: bOrders.length,
        revenue: bRevenue,
        pending: bPending,
      };
    });
  }, [branches, customers, staffList, orders, payments]);

  const chartData = useMemo(
    () =>
      branchMetrics.map((m) => ({
        name: m.branch.code || m.branch.name.slice(0, 12),
        revenue: m.revenue,
        orders: m.ordersCount,
      })),
    [branchMetrics]
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setCode('');
    setAddress('');
    setPhone('');
    setEmail('');
    setDescription('');
    setOperatingHours('Mon–Sat 7:30 AM – 8:00 PM');
    setManagerName('');
    setShowModal(true);
  };

  const openEdit = (b: Branch) => {
    setEditing(b);
    setName(b.name);
    setCode(b.code);
    setAddress(b.address);
    setPhone(b.phone);
    setEmail(b.email || '');
    setDescription(b.description || '');
    setOperatingHours(b.operatingHours || '');
    setManagerName(b.managerName || '');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount || !isSuperAdmin) return;
    setSaving(true);
    try {
      const cleanCode = code.trim().toUpperCase().slice(0, 24);
      if (editing) {
        await updateDoc(doc(db, 'branches', editing.branchId), {
          name: name.trim().slice(0, 120),
          code: cleanCode,
          address: address.trim().slice(0, 300),
          phone: phone.trim().slice(0, 32),
          email: email.trim().slice(0, 200),
          description: description.trim().slice(0, 400),
          operatingHours: operatingHours.trim().slice(0, 160),
          managerName: managerName.trim().slice(0, 120),
          updatedAt: serverTimestamp(),
        });
        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Updated Branch',
          entityType: 'branch',
          entityId: editing.branchId,
          details: `Updated branch ${name.trim()} (${cleanCode})`,
          branchId: editing.branchId,
        });
        pushToast('success', `Branch "${name.trim()}" updated.`);
      } else {
        const branchId = generateId('BR');
        await setDoc(doc(db, 'branches', branchId), {
          branchId,
          name: name.trim().slice(0, 120),
          code: cleanCode,
          address: address.trim().slice(0, 300),
          phone: phone.trim().slice(0, 32),
          email: email.trim().slice(0, 200),
          description: description.trim().slice(0, 400),
          operatingHours: operatingHours.trim().slice(0, 160),
          managerName: managerName.trim().slice(0, 120),
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Created Branch',
          entityType: 'branch',
          entityId: branchId,
          details: `Added new Noh Laundry branch ${name.trim()} (${cleanCode})`,
          branchId,
        });
        pushToast('success', `Branch "${name.trim()}" created.`);
      }
      setShowModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'branches');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (b: Branch) => {
    if (!isSuperAdmin || !firebaseUser || !userAccount) return;
    try {
      await updateDoc(doc(db, 'branches', b.branchId), {
        isActive: !b.isActive,
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: b.isActive ? 'Deactivated Branch' : 'Activated Branch',
        entityType: 'branch',
        entityId: b.branchId,
        details: `${b.name} set to ${!b.isActive ? 'Active' : 'Inactive'}`,
        branchId: b.branchId,
      });
      pushToast('info', `${b.name} is now ${!b.isActive ? 'Active' : 'Inactive'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `branches/${b.branchId}`);
    }
  };

  const handleDelete = async (b: Branch) => {
    if (!isSuperAdmin || !firebaseUser || !userAccount) return;
    const hasOrders = orders.some((o) => o.branchId === b.branchId);
    if (hasOrders) {
      pushToast(
        'error',
        `Cannot delete "${b.name}" because it has linked laundry orders. Deactivate it instead.`
      );
      return;
    }
    try {
      await deleteDoc(doc(db, 'branches', b.branchId));
      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Deleted Branch',
        entityType: 'branch',
        entityId: b.branchId,
        details: `Deleted branch ${b.name} (${b.code})`,
      });
      pushToast('info', `Branch "${b.name}" deleted.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `branches/${b.branchId}`);
    }
  };

  const axisStroke = theme === 'dark' ? '#94a3b8' : '#64748b';
  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '8px',
    fontSize: '12px',
    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Noh Laundry — Centralized Branch Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create and manage branches, assign managers, and compare live branch revenue &amp; throughput.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportBranchPerformanceReport({
                format: 'excel',
                branches,
                customers,
                staffList,
                orders,
                payments,
                settings,
                periodLabel: 'All Time',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() =>
              exportBranchPerformanceReport({
                format: 'pdf',
                branches,
                customers,
                staffList,
                orders,
                payments,
                settings,
                periodLabel: 'All Time',
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Branch
            </button>
          )}
        </div>
      </div>

      {/* Branch Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {branchMetrics.map(({ branch, customersCount, employeesCount, ordersCount, revenue, pending }) => (
          <div
            key={branch.branchId}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                      {branch.name}
                    </h2>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {branch.code}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                        branch.isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                      }`}
                    >
                      {branch.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Manager: <strong className="text-slate-800 dark:text-slate-200">{branch.managerName || 'Unassigned'}</strong>
                  </p>
                </div>
              </div>

              {isSuperAdmin && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(branch)}
                    className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                    title="Edit Branch"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleActive(branch)}
                    className="p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/60 rounded-md cursor-pointer"
                    title={branch.isActive ? 'Deactivate Branch' : 'Activate Branch'}
                  >
                    <Power className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(branch)}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-md cursor-pointer"
                    title="Delete Branch"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {branch.description && (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {branch.description}
              </p>
            )}

            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
              <p className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {branch.address}
              </p>
              <p className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  {branch.phone}
                </span>
                {branch.email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {branch.email}
                  </span>
                )}
              </p>
              {branch.operatingHours && (
                <p className="flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  {branch.operatingHours}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Users className="w-3 h-3" /> Customers
                </p>
                <p className="font-mono font-bold text-sm mt-0.5">{customersCount}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <UserCog className="w-3 h-3" /> Employees
                </p>
                <p className="font-mono font-bold text-sm mt-0.5">{employeesCount}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <ShoppingBag className="w-3 h-3" /> Orders
                </p>
                <p className="font-mono font-bold text-sm mt-0.5">{ordersCount}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Wallet className="w-3 h-3" /> Revenue
                </p>
                <p className="font-mono font-bold text-sm text-blue-600 dark:text-blue-400 mt-0.5">
                  {formatMoneyShort(revenue, currency)}
                </p>
                {pending > 0 && (
                  <p className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                    Due: {formatMoneyShort(pending, currency)}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Branch Revenue Comparison Chart */}
      {chartData.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Branch Revenue Performance Comparison ({currency})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified net payment collections per Noh Laundry branch
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: axisStroke, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: axisStroke, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => [formatMoney(Number(value ?? 0), currency), 'Net Revenue']}
                />
                <Bar dataKey="revenue" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Create / Edit Branch Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg my-6 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editing ? `Edit Branch — ${editing.name}` : 'Create New Noh Laundry Branch'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="text-xs font-semibold">Branch Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., CMC Michael Branch"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Branch Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="NOH-CMC"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    maxLength={32}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251 11 667 9021"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Branch Email</label>
                  <input
                    type="email"
                    maxLength={200}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cmc@nohlaundry.et"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Street Address *</label>
                <input
                  type="text"
                  required
                  maxLength={300}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="CMC Road, Addis Ababa"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Branch Manager / Admin</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={managerName}
                    onChange={(e) => setManagerName(e.target.value)}
                    placeholder="Manager Full Name"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Operating Hours</label>
                  <input
                    type="text"
                    maxLength={160}
                    value={operatingHours}
                    onChange={(e) => setOperatingHours(e.target.value)}
                    placeholder="Mon–Sat 7:30 AM – 8:00 PM"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Branch Description</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Services highlighted at this location..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
