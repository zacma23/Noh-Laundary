import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  UserPlus,
  Edit3,
  Trash2,
  Shield,
  Ban,
  CheckCircle2,
  X,
  BarChart3,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { logActivity } from '../../lib/bootstrap';
import { formatMoney, generateId } from '../../lib/helpers';
import { STAFF_PERMISSIONS_LIST, StaffMember, UserAccount, UserRole } from '../../types';

export const StaffModule: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    isBranchAdmin,
    filteredStaffList,
    usersList,
    filteredOrders,
    branches,
    settings,
    pushToast,
  } = useApp();
  const currency = settings?.currencyCode || 'ETB';
  const isBranchLocked = isBranchAdmin && !isSuperAdmin;

  const [subTab, setSubTab] = useState<'directory' | 'accounts' | 'performance'>('directory');

  // Staff modal state
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'branch_admin' | 'employee' | 'accountant'>('employee');
  const [branchId, setBranchId] = useState(
    isBranchLocked ? userAccount?.branchId || 'branch_main' : branches[0]?.branchId || 'branch_main'
  );
  const [permissions, setPermissions] = useState<string[]>([
    'register_customers',
    'create_orders',
    'update_order_status',
    'mark_collected',
    'print_receipts',
  ]);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setEmail('');
    setPhone('');
    setRole('employee');
    setBranchId(
      isBranchLocked
        ? userAccount?.branchId || 'branch_main'
        : branches[0]?.branchId || 'branch_main'
    );
    setPermissions([
      'register_customers',
      'create_orders',
      'update_order_status',
      'mark_collected',
      'print_receipts',
    ]);
    setShowModal(true);
  };

  const openEdit = (s: StaffMember) => {
    setEditing(s);
    setFullName(s.fullName);
    setEmail(s.email);
    setPhone(s.phone);
    setRole(
      s.role === 'admin'
        ? 'branch_admin'
        : s.role === 'staff'
          ? 'employee'
          : (s.role as 'branch_admin' | 'employee' | 'accountant')
    );
    setBranchId(s.branchId);
    setPermissions(s.permissions || []);
    setShowModal(true);
  };

  const togglePerm = (perm: string) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm].slice(0, 15)
    );
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    setSaving(true);
    try {
      const targetBranch = isBranchLocked ? userAccount.branchId || 'branch_main' : branchId;
      const targetRole = isBranchLocked ? 'employee' : role;
      const linkedUser = isSuperAdmin
        ? usersList.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())
        : undefined;

      if (editing) {
        const updatePayload: Record<string, unknown> = {
          uid: linkedUser?.uid || editing.uid || '',
          fullName: fullName.trim().slice(0, 120),
          email: email.trim().slice(0, 200),
          phone: phone.trim().slice(0, 32),
          role: targetRole,
          permissions,
          updatedAt: serverTimestamp(),
        };
        if (isSuperAdmin) {
          updatePayload.branchId = targetBranch;
        }
        await updateDoc(doc(db, 'staff', editing.staffId), updatePayload);
        if (isSuperAdmin && linkedUser && linkedUser.uid !== firebaseUser.uid) {
          await updateDoc(doc(db, 'users', linkedUser.uid), {
            role: targetRole,
            branchId: targetBranch,
            permissions,
            updatedAt: serverTimestamp(),
          });
        }
        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Updated Employee Profile',
          entityType: 'staff',
          entityId: editing.staffId,
          details: `${fullName} (${targetRole})`,
          branchId: targetBranch,
        });
        pushToast('success', `${fullName} updated.`);
      } else {
        const staffId = generateId('EMP');
        await setDoc(doc(db, 'staff', staffId), {
          staffId,
          uid: linkedUser?.uid || '',
          fullName: fullName.trim().slice(0, 120),
          email: email.trim().slice(0, 200),
          phone: phone.trim().slice(0, 32),
          role: targetRole,
          branchId: targetBranch,
          status: 'active',
          permissions,
          ordersHandled: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (isSuperAdmin && linkedUser && linkedUser.uid !== firebaseUser.uid) {
          await updateDoc(doc(db, 'users', linkedUser.uid), {
            role: targetRole,
            branchId: targetBranch,
            permissions,
            updatedAt: serverTimestamp(),
          });
        }
        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Added Employee',
          entityType: 'staff',
          entityId: staffId,
          details: `Added ${fullName} as ${targetRole}`,
          branchId: targetBranch,
        });
        pushToast('success', `${fullName} added to employee directory.`);
      }
      setShowModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'staff');
    } finally {
      setSaving(false);
    }
  };

  const toggleStaffStatus = async (s: StaffMember) => {
    try {
      const nextStatus = s.status === 'active' ? 'suspended' : 'active';
      await updateDoc(doc(db, 'staff', s.staffId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      if (isSuperAdmin && s.uid && s.uid !== firebaseUser?.uid) {
        await updateDoc(doc(db, 'users', s.uid), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      pushToast('info', `${s.fullName} marked as ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staff/${s.staffId}`);
    }
  };

  const deleteStaff = async (s: StaffMember) => {
    try {
      await deleteDoc(doc(db, 'staff', s.staffId));
      pushToast('info', `${s.fullName} removed from directory.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staff/${s.staffId}`);
    }
  };

  const updateUserRole = async (u: UserAccount, nextRole: UserRole) => {
    if (!firebaseUser || !userAccount || !isSuperAdmin) return;
    if (u.uid === firebaseUser.uid) {
      pushToast('error', 'You cannot downgrade your own active Super Admin role.');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Changed User Role',
        entityType: 'user',
        entityId: u.uid,
        details: `${u.email}: ${u.role} → ${nextRole}`,
      });
      pushToast('success', `${u.fullName} role updated to ${nextRole}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const updateUserBranch = async (u: UserAccount, nextBranchId: string) => {
    if (!firebaseUser || !userAccount || !isSuperAdmin) return;
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        branchId: nextBranchId,
        updatedAt: serverTimestamp(),
      });
      pushToast('success', `${u.fullName} assigned to branch.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const toggleUserStatus = async (u: UserAccount) => {
    if (!isSuperAdmin || u.uid === firebaseUser?.uid) return;
    try {
      const nextStatus = u.status === 'active' ? 'suspended' : 'active';
      await updateDoc(doc(db, 'users', u.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      pushToast('info', `${u.fullName} is now ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const performanceRows = useMemo(() => {
    const map = new Map<
      string,
      { name: string; uid: string; ordersHandled: number; completed: number; totalValue: number }
    >();

    for (const o of filteredOrders) {
      const staffUid = o.assignedStaffUid || o.createdByUid;
      const staffName = o.assignedStaffName || o.createdByName || 'Unknown';
      if (!staffUid) continue;
      const prev = map.get(staffUid) || {
        name: staffName,
        uid: staffUid,
        ordersHandled: 0,
        completed: 0,
        totalValue: 0,
      };
      prev.ordersHandled += 1;
      if (['Finished', 'Ready for Pickup', 'Collected'].includes(o.status)) {
        prev.completed += 1;
      }
      if (o.status !== 'Cancelled') {
        prev.totalValue += o.grandTotal;
      }
      map.set(staffUid, prev);
    }

    return Array.from(map.values()).sort((a, b) => b.ordersHandled - a.ordersHandled);
  }, [filteredOrders]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {isSuperAdmin
              ? 'Employees, Branch Admins & Role Access'
              : 'Branch Employees Management'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {isSuperAdmin
              ? 'Manage Branch Admins, Employees, and Accountants across all Noh Laundry branches.'
              : 'Add and manage employees assigned to your Noh Laundry branch.'}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          {isSuperAdmin ? 'Add Employee / Admin' : 'Add Branch Employee'}
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
        {(
          [
            ['directory', `Employees Directory (${filteredStaffList.length})`],
            ...(isSuperAdmin
              ? ([['accounts', `Live Accounts & RBAC (${usersList.length})`]] as const)
              : []),
            ['performance', 'Employee Performance'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
              subTab === id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {subTab === 'directory' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Employee</th>
                  <th className="text-left font-semibold px-4 py-3">Role · Branch</th>
                  <th className="text-left font-semibold px-4 py-3">Permissions</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStaffList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      No employees added yet.
                    </td>
                  </tr>
                ) : (
                  filteredStaffList.map((s) => {
                    const br = branches.find((b) => b.branchId === s.branchId);
                    const canManageRow =
                      isSuperAdmin || (isBranchAdmin && (s.role === 'employee' || s.role === 'staff'));
                    return (
                      <tr key={s.staffId}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {s.fullName}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {s.email} · {s.phone}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium capitalize text-slate-800 dark:text-slate-200">
                            {s.role.replace('_', ' ')}
                          </p>
                          <p className="text-[11px] text-slate-500">{br?.name || s.branchId}</p>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-slate-400 max-w-xs">
                          {(s.permissions || []).length > 0
                            ? s.permissions.map((p) => p.replace(/_/g, ' ')).join(' · ')
                            : 'Default role access'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs font-semibold ${
                              s.status === 'active'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {s.status === 'active' ? 'Active' : 'Suspended'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canManageRow && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(s)}
                                className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                                title="Edit"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void toggleStaffStatus(s)}
                                className="p-1.5 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/60 rounded-md cursor-pointer"
                                title={s.status === 'active' ? 'Suspend' : 'Activate'}
                              >
                                {s.status === 'active' ? (
                                  <Ban className="w-3.5 h-3.5" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteStaff(s)}
                                className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-md cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
        </div>
      )}

      {subTab === 'accounts' && isSuperAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              Assign live Firebase Authentication users to Super Admin, Branch Admin, Employee, Accountant, or Customer roles and lock their branch assignment.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">User Account</th>
                  <th className="text-left font-semibold px-4 py-3">Assigned Role</th>
                  <th className="text-left font-semibold px-4 py-3">Assigned Branch</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {usersList.map((u) => {
                  const isSelf = u.uid === firebaseUser?.uid;
                  return (
                    <tr key={u.uid}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {u.fullName} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="text-[11px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) => void updateUserRole(u, e.target.value as UserRole)}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md disabled:opacity-60"
                        >
                          <option value="customer">Customer</option>
                          <option value="employee">Employee</option>
                          <option value="accountant">Accountant</option>
                          <option value="branch_admin">Branch Admin</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={u.branchId || 'branch_main'}
                          onChange={(e) => void updateUserBranch(u, e.target.value)}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                        >
                          {branches.map((b) => (
                            <option key={b.branchId} value={b.branchId}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            u.status === 'active'
                              ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                              : 'font-semibold text-rose-600 dark:text-rose-400'
                          }
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => void toggleUserStatus(u)}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                          >
                            {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'performance' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <BarChart3 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Employee Order Throughput &amp; Completion Report</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Employee Name</th>
                  <th className="text-right font-semibold px-4 py-3">Orders Handled</th>
                  <th className="text-right font-semibold px-4 py-3">Finished / Ready / Collected</th>
                  <th className="text-right font-semibold px-4 py-3">Completion Rate</th>
                  <th className="text-right font-semibold px-4 py-3">Order Value Handled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {performanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      Performance metrics appear automatically as employees process orders.
                    </td>
                  </tr>
                ) : (
                  performanceRows.map((row) => {
                    const rate = row.ordersHandled
                      ? Math.round((row.completed / row.ordersHandled) * 100)
                      : 0;
                    return (
                      <tr key={row.uid}>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          {row.name}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {row.ordersHandled}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {row.completed}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{rate}%</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                          {formatMoney(row.totalValue, currency)}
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

      {/* Add / Edit Staff Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg my-6 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editing ? `Edit ${editing.fullName}` : 'Add Noh Laundry Team Member'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStaff} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Full Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Phone *</label>
                  <input
                    type="tel"
                    required
                    maxLength={32}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Google / Login Email *</label>
                <input
                  type="email"
                  required
                  maxLength={200}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="employee@nohlaundry.et"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Role *</label>
                  <select
                    disabled={isBranchLocked}
                    value={role}
                    onChange={(e) =>
                      setRole(e.target.value as 'branch_admin' | 'employee' | 'accountant')
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                  >
                    <option value="employee">Employee</option>
                    {isSuperAdmin && <option value="branch_admin">Branch Admin</option>}
                    {isSuperAdmin && <option value="accountant">Accountant</option>}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Branch</label>
                  <select
                    disabled={isBranchLocked}
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
                  >
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold">Granular Permissions</label>
                <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  {STAFF_PERMISSIONS_LIST.map((perm) => (
                    <label key={perm} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={permissions.includes(perm)}
                        onChange={() => togglePerm(perm)}
                        className="rounded border-slate-300"
                      />
                      <span className="capitalize">{perm.replace(/_/g, ' ')}</span>
                    </label>
                  ))}
                </div>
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
                  {saving ? 'Saving...' : 'Save Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
