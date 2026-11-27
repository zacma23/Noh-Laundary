import React, { useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import {
  Search,
  UserPlus,
  Edit3,
  ShoppingBag,
  X,
  AlertCircle,
  Award,
  ChevronLeft,
  ChevronRight,
  Eye,
  Ban,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { logActivity } from '../../lib/bootstrap';
import {
  formatDateOnly,
  formatDateTime,
  formatMoney,
  generateId,
  getPaymentBadgeClasses,
  getStatusColorClasses,
  normalizePhone,
} from '../../lib/helpers';
import { Customer } from '../../types';

interface CustomersModuleProps {
  onNewOrderForCustomer: (customerId: string) => void;
}

const PAGE_SIZE = 10;

export const CustomersModule: React.FC<CustomersModuleProps> = ({ onNewOrderForCustomer }) => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    isBranchAdmin,
    isEmployee,
    filteredCustomers,
    filteredOrders,
    filteredPayments,
    branches,
    settings,
    selectedBranchId,
    pushToast,
  } = useApp();

  const isBranchLocked = (isBranchAdmin || isEmployee) && !isSuperAdmin;
  const currency = settings?.currencyCode || 'ETB';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [profileCustomer, setProfileCustomer] = useState<Customer | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [branchId, setBranchId] = useState(
    isBranchLocked
      ? userAccount?.branchId || 'branch_main'
      : selectedBranchId !== 'all'
        ? selectedBranchId
        : branches[0]?.branchId || 'branch_main'
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const matched = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return filteredCustomers;
    return filteredCustomers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.customerId.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
    );
  }, [filteredCustomers, search]);

  const totalPages = Math.max(1, Math.ceil(matched.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = matched.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setFullName('');
    setPhone('');
    setAltPhone('');
    setEmail('');
    setAddress('');
    setBranchId(
      isBranchLocked
        ? userAccount?.branchId || 'branch_main'
        : selectedBranchId !== 'all'
          ? selectedBranchId
          : branches[0]?.branchId || 'branch_main'
    );
    setErrorMsg('');
    setShowModal(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setFullName(c.fullName);
    setPhone(c.phone);
    setAltPhone(c.altPhone || '');
    setEmail(c.email || '');
    setAddress(c.address || '');
    setBranchId(c.branchId);
    setErrorMsg('');
    setShowModal(true);
  };

  const toggleCustomerStatus = async (c: Customer) => {
    if (!firebaseUser || !userAccount) return;
    const nextStatus = (c.status || 'active') === 'active' ? 'suspended' : 'active';
    try {
      await updateDoc(doc(db, 'customers', c.customerId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: nextStatus === 'active' ? 'Activated Customer' : 'Deactivated Customer',
        entityType: 'customer',
        entityId: c.customerId,
        details: `${c.fullName} marked as ${nextStatus}`,
        branchId: c.branchId,
      });
      pushToast('info', `${c.fullName} is now ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `customers/${c.customerId}`);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!firebaseUser || !userAccount) return;

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const normalized = normalizePhone(cleanPhone);

    if (!cleanName) {
      setErrorMsg('Full Name is required.');
      return;
    }
    if (normalized.length < 6) {
      setErrorMsg('Phone number must contain at least 6 digits.');
      return;
    }

    setSaving(true);
    try {
      if (editingCustomer) {
        const updateFields: Record<string, unknown> = {
          fullName: cleanName.slice(0, 120),
          phone: cleanPhone.slice(0, 32),
          normalizedPhone: normalized,
          altPhone: altPhone.trim().slice(0, 32),
          email: email.trim().slice(0, 200),
          address: address.trim().slice(0, 300),
          updatedAt: serverTimestamp(),
        };
        if (isSuperAdmin) {
          updateFields.branchId = branchId;
        }

        if (normalized !== editingCustomer.normalizedPhone) {
          const phoneRef = doc(db, 'phoneDirectory', normalized);
          const snap = await getDoc(phoneRef);
          if (snap.exists() && snap.data()?.customerId !== editingCustomer.customerId) {
            setErrorMsg('Another customer is already registered with this phone number.');
            setSaving(false);
            return;
          }
          const batch = writeBatch(db);
          batch.set(phoneRef, {
            normalizedPhone: normalized,
            customerId: editingCustomer.customerId,
            ownerUid: editingCustomer.ownerUid,
            createdAt: serverTimestamp(),
          });
          batch.update(doc(db, 'customers', editingCustomer.customerId), updateFields);
          await batch.commit();
        } else {
          await updateDoc(doc(db, 'customers', editingCustomer.customerId), updateFields);
        }

        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Updated Customer Profile',
          entityType: 'customer',
          entityId: editingCustomer.customerId,
          details: `Updated details for ${cleanName} (${cleanPhone})`,
          branchId: editingCustomer.branchId,
        });

        pushToast('success', `Customer ${cleanName} updated.`);
      } else {
        const phoneRef = doc(db, 'phoneDirectory', normalized);
        const existingPhone = await getDoc(phoneRef);
        if (existingPhone.exists()) {
          setErrorMsg(
            `Duplicate prevented: phone ${cleanPhone} is already linked to customer ${existingPhone.data()?.customerId}.`
          );
          setSaving(false);
          return;
        }

        const customerId = generateId('CUST');
        const ownerUid = `walkin_${customerId}`;
        const batch = writeBatch(db);

        batch.set(doc(db, 'customers', customerId), {
          customerId,
          ownerUid,
          fullName: cleanName.slice(0, 120),
          phone: cleanPhone.slice(0, 32),
          normalizedPhone: normalized,
          altPhone: altPhone.trim().slice(0, 32),
          email: email.trim().slice(0, 200),
          address: address.trim().slice(0, 300),
          branchId,
          status: 'active',
          loyaltyPoints: 0,
          totalOrders: 0,
          totalSpent: 0,
          createdByUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(phoneRef, {
          normalizedPhone: normalized,
          customerId,
          ownerUid,
          createdAt: serverTimestamp(),
        });

        await batch.commit();

        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Registered Customer',
          entityType: 'customer',
          entityId: customerId,
          details: `Registered ${cleanName} (${cleanPhone})`,
          branchId,
        });

        pushToast('success', `Customer ${cleanName} (${customerId}) registered.`);
      }

      setShowModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'customers');
    } finally {
      setSaving(false);
    }
  };

  const profileOrders = useMemo(
    () =>
      profileCustomer
        ? filteredOrders.filter((o) => o.customerId === profileCustomer.customerId)
        : [],
    [profileCustomer, filteredOrders]
  );

  const profilePayments = useMemo(
    () =>
      profileCustomer
        ? filteredPayments.filter((p) => p.customerId === profileCustomer.customerId)
        : [],
    [profileCustomer, filteredPayments]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Customer Directory &amp; Profiles
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage branch customers, view order &amp; payment histories, and prevent duplicate registrations.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Register Customer
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by full name, phone number, email, or Customer ID..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Customers Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {paginated.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No customers found.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Register your first customer
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Customer / Branch</th>
                  <th className="text-left font-semibold px-4 py-3">Contact</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Orders</th>
                  <th className="text-right font-semibold px-4 py-3">Total Spent</th>
                  <th className="text-right font-semibold px-4 py-3">Loyalty</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginated.map((c) => {
                  const brName = branches.find((b) => b.branchId === c.branchId)?.name || c.branchId;
                  const isActive = (c.status || 'active') === 'active';
                  return (
                    <tr
                      key={c.customerId}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{c.customerId}</span> · {brName}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-slate-800 dark:text-slate-200">{c.phone}</p>
                        {(c.altPhone || c.email) && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {[c.altPhone, c.email].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`text-xs font-semibold ${
                            isActive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{c.totalOrders}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                        {formatMoney(c.totalSpent, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold">
                          <Award className="w-3.5 h-3.5" />
                          {c.loyaltyPoints}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onNewOrderForCustomer(c.customerId)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md cursor-pointer"
                          >
                            <ShoppingBag className="w-3 h-3" />
                            Order
                          </button>
                          <button
                            type="button"
                            onClick={() => setProfileCustomer(c)}
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="View History"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Edit Customer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleCustomerStatus(c)}
                            className="p-1.5 rounded-md text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/60 cursor-pointer"
                            title={isActive ? 'Deactivate' : 'Activate'}
                          >
                            {isActive ? <Ban className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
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

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
          <span>
            Showing {matched.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, matched.length)} of {matched.length} customers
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

      {/* Customer Profile & History Modal */}
      {profileCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl my-6 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">{profileCustomer.fullName}</h3>
                <p className="text-xs font-mono text-slate-500">
                  {profileCustomer.customerId} · {profileCustomer.phone} · Registered{' '}
                  {profileCustomer.createdAt?.toDate
                    ? formatDateOnly(profileCustomer.createdAt.toDate().toISOString())
                    : '—'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProfileCustomer(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Total Orders</p>
                  <p className="font-mono font-bold text-lg mt-0.5">{profileOrders.length}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Total Spent</p>
                  <p className="font-mono font-bold text-lg mt-0.5 text-blue-600 dark:text-blue-400">
                    {formatMoney(profileCustomer.totalSpent, currency)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <p className="text-slate-500">Loyalty Points</p>
                  <p className="font-mono font-bold text-lg mt-0.5">{profileCustomer.loyaltyPoints}</p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold">Order History ({profileOrders.length})</p>
                {profileOrders.length === 0 ? (
                  <p className="text-slate-500">No orders placed yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {profileOrders.slice(0, 10).map((o) => (
                      <div key={o.orderId} className="p-3 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-mono font-semibold text-blue-600 dark:text-blue-400">
                            #{o.trackingNumber}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatDateTime(o.registrationDate)} · {o.serviceName}
                          </p>
                        </div>
                        <div className="text-right space-y-1">
                          <p className="font-mono font-semibold">{formatMoney(o.grandTotal, currency)}</p>
                          <div className="flex items-center gap-1 justify-end">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getStatusColorClasses(o.status)}`}
                            >
                              {o.status}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getPaymentBadgeClasses(o.paymentStatus)}`}
                            >
                              {o.paymentStatus}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {profilePayments.length > 0 && (
                <div className="space-y-2">
                  <p className="font-semibold">Payment History ({profilePayments.length})</p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {profilePayments.slice(0, 8).map((p) => (
                      <div key={p.paymentId} className="p-3 flex items-center justify-between">
                        <div>
                          <p className="font-medium">
                            {p.method} {p.referenceNumber ? `(${p.referenceNumber})` : ''}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500">{p.paymentDate}</p>
                        </div>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatMoney(p.amount, p.currencyCode)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
                {editingCustomer ? `Edit Customer (${editingCustomer.customerId})` : 'Register New Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Hanna Tesfaye"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={32}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+251 911 234567"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Alternative Phone
                  </label>
                  <input
                    type="tel"
                    maxLength={32}
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Email Address
                  </label>
                  <input
                    type="email"
                    maxLength={200}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Branch
                  </label>
                  <select
                    disabled={isBranchLocked}
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                  >
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Address
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Sub-city, Woreda, Building / Street"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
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
                  {saving ? 'Saving...' : editingCustomer ? 'Save Changes' : 'Register Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
