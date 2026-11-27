import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Save, AlertCircle, Building2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { generateId, normalizePhone } from '../../lib/helpers';

export const CustomerProfileModule: React.FC = () => {
  const { firebaseUser, userAccount, myCustomerProfile, branches, pushToast } = useApp();

  const activeBranches = branches.filter((b) => b.isActive);
  const defaultBranchId =
    myCustomerProfile?.branchId ||
    userAccount?.branchId ||
    activeBranches[0]?.branchId ||
    branches[0]?.branchId ||
    'branch_main';

  const [fullName, setFullName] = useState(
    myCustomerProfile?.fullName || userAccount?.fullName || ''
  );
  const [phone, setPhone] = useState(myCustomerProfile?.phone || userAccount?.phone || '');
  const [altPhone, setAltPhone] = useState(
    myCustomerProfile?.altPhone || userAccount?.altPhone || ''
  );
  const [address, setAddress] = useState(myCustomerProfile?.address || userAccount?.address || '');
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setFullName(myCustomerProfile?.fullName || userAccount?.fullName || '');
    setPhone(myCustomerProfile?.phone || userAccount?.phone || '');
    setAltPhone(myCustomerProfile?.altPhone || userAccount?.altPhone || '');
    setAddress(myCustomerProfile?.address || userAccount?.address || '');
    setBranchId(
      myCustomerProfile?.branchId ||
        userAccount?.branchId ||
        activeBranches[0]?.branchId ||
        branches[0]?.branchId ||
        'branch_main'
    );
  }, [myCustomerProfile, userAccount, branches.length]);

  const selectedBranch = branches.find((b) => b.branchId === branchId);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    setErrorMsg('');

    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();
    const normalized = normalizePhone(cleanPhone);

    if (!cleanName) {
      setErrorMsg('Full Name is required.');
      return;
    }
    if (normalized.length < 6) {
      setErrorMsg('Enter a valid phone number (minimum 6 digits).');
      return;
    }

    const chosenBranch = branchId || activeBranches[0]?.branchId || 'branch_main';

    setSaving(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', firebaseUser.uid), {
        fullName: cleanName.slice(0, 120),
        phone: cleanPhone.slice(0, 32),
        altPhone: altPhone.trim().slice(0, 32),
        address: address.trim().slice(0, 300),
        branchId: chosenBranch,
        updatedAt: serverTimestamp(),
      });

      if (myCustomerProfile) {
        if (normalized !== myCustomerProfile.normalizedPhone) {
          const phoneRef = doc(db, 'phoneDirectory', normalized);
          const phoneSnap = await getDoc(phoneRef);
          if (phoneSnap.exists() && phoneSnap.data()?.ownerUid !== firebaseUser.uid) {
            setErrorMsg('This phone number is already registered to another customer.');
            setSaving(false);
            return;
          }
          batch.set(phoneRef, {
            normalizedPhone: normalized,
            customerId: myCustomerProfile.customerId,
            ownerUid: firebaseUser.uid,
            createdAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'customers', myCustomerProfile.customerId), {
          fullName: cleanName.slice(0, 120),
          phone: cleanPhone.slice(0, 32),
          normalizedPhone: normalized,
          altPhone: altPhone.trim().slice(0, 32),
          email: (firebaseUser.email || '').slice(0, 200),
          address: address.trim().slice(0, 300),
          branchId: chosenBranch,
          updatedAt: serverTimestamp(),
        });
      } else {
        const phoneRef = doc(db, 'phoneDirectory', normalized);
        const phoneSnap = await getDoc(phoneRef);
        if (phoneSnap.exists()) {
          setErrorMsg('This phone number is already registered.');
          setSaving(false);
          return;
        }
        const newCustId = generateId('CUST');
        batch.set(doc(db, 'customers', newCustId), {
          customerId: newCustId,
          ownerUid: firebaseUser.uid,
          fullName: cleanName.slice(0, 120),
          phone: cleanPhone.slice(0, 32),
          normalizedPhone: normalized,
          altPhone: altPhone.trim().slice(0, 32),
          email: (firebaseUser.email || '').slice(0, 200),
          address: address.trim().slice(0, 300),
          branchId: chosenBranch,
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
          customerId: newCustId,
          ownerUid: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      pushToast('success', 'Your Noh Laundry profile and preferred branch have been saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'customers');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
          My Branch &amp; Customer Profile
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Choose your preferred Noh Laundry branch and keep your phone number updated for Ready for
          Pickup SMS alerts.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {myCustomerProfile && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              Customer ID: <strong className="font-mono">{myCustomerProfile.customerId}</strong>
            </span>
            <span>
              Loyalty Points:{' '}
              <strong className="font-mono text-blue-600 dark:text-blue-400">
                {myCustomerProfile.loyaltyPoints}
              </strong>
            </span>
          </div>
        )}

        {/* Preferred Noh Laundry Branch */}
        <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-2">
          <label className="text-xs font-semibold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Preferred Noh Laundry Branch *
          </label>
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-blue-200 dark:border-blue-800 rounded-lg"
          >
            {(activeBranches.length > 0 ? activeBranches : branches).map((b) => (
              <option key={b.branchId} value={b.branchId}>
                {b.name} ({b.code}) — {b.address}
              </option>
            ))}
          </select>
          {selectedBranch && (
            <p className="text-[11px] text-blue-800 dark:text-blue-300">
              Contact: <span className="font-mono">{selectedBranch.phone}</span>
              {selectedBranch.operatingHours ? ` · Hours: ${selectedBranch.operatingHours}` : ''}
            </p>
          )}
        </div>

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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Primary Phone Number (for SMS alerts) *</label>
            <input
              type="tel"
              required
              maxLength={32}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+251 911 234567"
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Alternative Phone</label>
            <input
              type="tel"
              maxLength={32}
              value={altPhone}
              onChange={(e) => setAltPhone(e.target.value)}
              placeholder="Optional"
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Email Address</label>
          <input
            type="email"
            disabled
            value={firebaseUser?.email || ''}
            className="w-full px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-500"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Delivery / Home Address</label>
          <input
            type="text"
            maxLength={300}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Sub-city, Street, Apartment / House #"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Profile & Preferred Branch'}
          </button>
        </div>
      </form>
    </div>
  );
};
