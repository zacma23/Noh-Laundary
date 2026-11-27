import React, { useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  X,
  Plus,
  Trash2,
  Calculator,
  UserPlus,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { createNotification, logActivity } from '../lib/bootstrap';
import {
  addHoursIso,
  calculateOrderPricing,
  formatMoney,
  generateId,
  normalizePhone,
  round2,
} from '../lib/helpers';
import { Customer, LaundryOrder } from '../types';

interface OrderFormModalProps {
  onClose: () => void;
  onOrderCreated: (order: LaundryOrder) => void;
  preselectedCustomerId?: string;
}

export const OrderFormModal: React.FC<OrderFormModalProps> = ({
  onClose,
  onOrderCreated,
  preselectedCustomerId,
}) => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    isBranchAdmin,
    isEmployee,
    activePortal,
    settings,
    branches,
    clothingTypes,
    laundryServices,
    filteredCustomers,
    myCustomerProfile,
    selectedBranchId,
    pushToast,
  } = useApp();

  const isStaffOrAdminMode =
    (isSuperAdmin || isBranchAdmin || isEmployee) && activePortal !== 'customer';
  const isBranchLocked = (isBranchAdmin || isEmployee) && !isSuperAdmin;
  const currency = settings?.currencyCode || 'ETB';
  const activeClothingTypes = useMemo(
    () => clothingTypes.filter((c) => c.isActive),
    [clothingTypes]
  );
  const activeServices = useMemo(
    () => laundryServices.filter((s) => s.isActive),
    [laundryServices]
  );
  const activeBranches = useMemo(() => branches.filter((b) => b.isActive), [branches]);

  const defaultBranchId = isBranchLocked
    ? userAccount?.branchId || 'branch_main'
    : !isStaffOrAdminMode && myCustomerProfile?.branchId
      ? myCustomerProfile.branchId
      : selectedBranchId !== 'all'
        ? selectedBranchId
        : activeBranches[0]?.branchId || 'branch_main';

  const [branchId, setBranchId] = useState(defaultBranchId);
  const [customerId, setCustomerId] = useState(
    preselectedCustomerId || (!isStaffOrAdminMode ? myCustomerProfile?.customerId || '' : '')
  );
  const [customerSearch, setCustomerSearch] = useState('');
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);

  // Quick inline customer registration fields
  const [qcFullName, setQcFullName] = useState(
    !isStaffOrAdminMode ? userAccount?.fullName || '' : ''
  );
  const [qcPhone, setQcPhone] = useState(!isStaffOrAdminMode ? userAccount?.phone || '' : '');
  const [qcAddress, setQcAddress] = useState(
    !isStaffOrAdminMode ? userAccount?.address || '' : ''
  );

  const [serviceId, setServiceId] = useState(activeServices[0]?.serviceId || '');
  const selectedService = useMemo(
    () => activeServices.find((s) => s.serviceId === serviceId) || activeServices[0],
    [activeServices, serviceId]
  );

  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(() =>
    addHoursIso(selectedService?.expectedHours || 48)
  );
  const [extraCharges, setExtraCharges] = useState<number>(0);
  const [discount, setDiscount] = useState<number>(0);
  const [specialInstructions, setSpecialInstructions] = useState('');

  const [rows, setRows] = useState<{ clothingTypeId: string; quantity: number }[]>([
    { clothingTypeId: activeClothingTypes[0]?.typeId || '', quantity: 1 },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const matchingCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const pool = filteredCustomers.filter((c) => c.status !== 'suspended');
    if (!q) return pool.slice(0, 50);
    return pool.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.customerId.toLowerCase().includes(q)
    );
  }, [filteredCustomers, customerSearch]);

  const selectedCustomer: Customer | undefined = useMemo(() => {
    if (!isStaffOrAdminMode) return myCustomerProfile ?? undefined;
    return filteredCustomers.find((c) => c.customerId === customerId);
  }, [isStaffOrAdminMode, myCustomerProfile, filteredCustomers, customerId]);

  const pricing = useMemo(
    () =>
      calculateOrderPricing({
        selectedItems: rows,
        clothingTypes: activeClothingTypes,
        service: selectedService,
        extraCharges: isStaffOrAdminMode ? extraCharges : 0,
        discount: isStaffOrAdminMode ? discount : 0,
      }),
    [rows, activeClothingTypes, selectedService, extraCharges, discount, isStaffOrAdminMode]
  );

  const handleServiceChange = (newServiceId: string) => {
    setServiceId(newServiceId);
    const srv = activeServices.find((s) => s.serviceId === newServiceId);
    if (srv) {
      setExpectedDeliveryDate(addHoursIso(srv.expectedHours));
    }
  };

  const addRow = () => {
    if (rows.length >= 50) return;
    const usedIds = new Set(rows.map((r) => r.clothingTypeId));
    const nextType = activeClothingTypes.find((c) => !usedIds.has(c.typeId)) || activeClothingTypes[0];
    setRows((prev) => [...prev, { clothingTypeId: nextType?.typeId || '', quantity: 1 }]);
  };

  const updateRow = (index: number, patch: Partial<{ clothingTypeId: string; quantity: number }>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const applyLoyaltyDiscount = () => {
    if (!selectedCustomer || !isStaffOrAdminMode) return;
    const pointValue = settings?.loyaltyPointValue ?? 1;
    const maxRedeem = round2(selectedCustomer.loyaltyPoints * pointValue);
    const usable = Math.min(maxRedeem, pricing.subtotal + pricing.additionalCharges);
    setDiscount(usable);
  };

  const registerQuickCustomer = async (): Promise<Customer> => {
    if (!firebaseUser) throw new Error('You must be signed in.');
    const cleanName = qcFullName.trim();
    const cleanPhone = qcPhone.trim();
    const normalized = normalizePhone(cleanPhone);

    if (!cleanName) throw new Error('Customer full name is required.');
    if (normalized.length < 6) throw new Error('Please enter a valid phone number (at least 6 digits).');

    const phoneRef = doc(db, 'phoneDirectory', normalized);
    const phoneSnap = await getDoc(phoneRef);
    if (phoneSnap.exists()) {
      throw new Error('A customer with this phone number is already registered.');
    }

    const newCustId = generateId('CUST');
    const ownerUid = isStaffOrAdminMode ? `walkin_${newCustId}` : firebaseUser.uid;
    const nowBatch = writeBatch(db);

    const newCustomerPayload = {
      customerId: newCustId,
      ownerUid,
      fullName: cleanName.slice(0, 120),
      phone: cleanPhone.slice(0, 32),
      normalizedPhone: normalized,
      altPhone: '',
      email: !isStaffOrAdminMode ? (firebaseUser.email || '').slice(0, 200) : '',
      address: qcAddress.trim().slice(0, 300),
      branchId,
      status: 'active' as const,
      loyaltyPoints: 0,
      totalOrders: 0,
      totalSpent: 0,
      createdByUid: firebaseUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    nowBatch.set(doc(db, 'customers', newCustId), newCustomerPayload);
    nowBatch.set(phoneRef, {
      normalizedPhone: normalized,
      customerId: newCustId,
      ownerUid,
      createdAt: serverTimestamp(),
    });
    await nowBatch.commit();

    return {
      ...newCustomerPayload,
      createdAt: null,
      updatedAt: null,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!firebaseUser || !userAccount) {
      setErrorMsg('Session expired. Please sign in again.');
      return;
    }

    if (!selectedService) {
      setErrorMsg('Please select an active laundry service.');
      return;
    }

    if (pricing.items.length === 0) {
      setErrorMsg('Add at least one clothing category with quantity 1 or more.');
      return;
    }

    setSubmitting(true);
    try {
      let targetCustomer = selectedCustomer;
      if (!targetCustomer) {
        if (showQuickCustomer || !isStaffOrAdminMode) {
          targetCustomer = await registerQuickCustomer();
        } else {
          throw new Error('Please select an existing customer or use Quick Register.');
        }
      }

      // Re-fetch authoritative service & clothing prices from Firestore
      const srvSnap = await getDoc(doc(db, 'laundryServices', selectedService.serviceId));
      if (!srvSnap.exists()) {
        throw new Error('Selected laundry service is no longer available.');
      }
      const authService = srvSnap.data() as typeof selectedService;

      const freshCatalog: typeof activeClothingTypes = [];
      for (const row of rows) {
        if (row.quantity <= 0 || !row.clothingTypeId) continue;
        const ctSnap = await getDoc(doc(db, 'clothingTypes', row.clothingTypeId));
        if (!ctSnap.exists()) {
          throw new Error('One of the selected clothing categories is no longer available.');
        }
        freshCatalog.push(ctSnap.data() as (typeof activeClothingTypes)[0]);
      }

      const verifiedPricing = calculateOrderPricing({
        selectedItems: rows,
        clothingTypes: freshCatalog,
        service: authService,
        extraCharges: isStaffOrAdminMode ? extraCharges : 0,
        discount: isStaffOrAdminMode ? discount : 0,
      });

      if (verifiedPricing.items.length === 0) {
        throw new Error('No valid clothing items found.');
      }

      const orderId = generateId('ORD');
      const trackingNumber = generateId('NOH');
      const receiptNumber = generateId('RCP');
      const nowIso = new Date().toISOString();
      const initialStatus = isStaffOrAdminMode ? ('Order Received' as const) : ('Payment Pending' as const);

      const orderPayload = {
        orderId,
        trackingNumber,
        receiptNumber,
        branchId,
        customerId: targetCustomer.customerId,
        customerUid: isStaffOrAdminMode ? targetCustomer.ownerUid : firebaseUser.uid,
        customerName: targetCustomer.fullName.slice(0, 120),
        customerPhone: targetCustomer.phone.slice(0, 32),
        serviceId: authService.serviceId,
        serviceName: authService.name.slice(0, 100),
        serviceMultiplier: verifiedPricing.serviceMultiplier,
        serviceSurcharge: verifiedPricing.serviceSurcharge,
        items: verifiedPricing.items,
        subtotal: verifiedPricing.subtotal,
        additionalCharges: verifiedPricing.additionalCharges,
        discount: verifiedPricing.discount,
        grandTotal: verifiedPricing.grandTotal,
        amountPaid: 0,
        remainingBalance: verifiedPricing.grandTotal,
        paymentStatus: 'Unpaid' as const,
        status: initialStatus,
        specialInstructions: specialInstructions.trim().slice(0, 1000),
        registrationDate: nowIso,
        expectedDeliveryDate: expectedDeliveryDate || addHoursIso(authService.expectedHours),
        assignedStaffUid: isEmployee ? firebaseUser.uid : '',
        assignedStaffName: isEmployee ? userAccount.fullName.slice(0, 120) : '',
        createdByUid: firebaseUser.uid,
        createdByName: userAccount.fullName.slice(0, 120),
        statusHistory: [
          {
            previousStatus: '',
            status: initialStatus,
            timestamp: nowIso,
            updatedByUid: firebaseUser.uid,
            updatedByName: userAccount.fullName.slice(0, 120),
            note: isStaffOrAdminMode
              ? 'Registered at Noh Laundry branch counter'
              : 'Submitted via Noh Laundry Customer Portal',
          },
        ],
        completedAt: '',
        collectedAt: '',
        customerConfirmed: false,
        readyNotificationSent: false,
        currencyCode: currency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', orderId), orderPayload);
      batch.update(doc(db, 'customers', targetCustomer.customerId), {
        totalOrders: (targetCustomer.totalOrders || 0) + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const branchObj = branches.find((b) => b.branchId === branchId);

      await createNotification({
        recipientUid: orderPayload.customerUid,
        customerId: targetCustomer.customerId,
        customerPhone: targetCustomer.phone,
        branchId,
        orderId,
        trackingNumber,
        eventType: 'order_registered',
        title: `Order #${trackingNumber} Registered`,
        message: `Your Noh Laundry order at ${branchObj?.name || 'our branch'} (${verifiedPricing.items.reduce((s, i) => s + i.quantity, 0)} pieces) has been created. Total: ${formatMoney(verifiedPricing.grandTotal, currency)}. Upload your payment receipt to start processing.`,
      });

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Created Laundry Order',
        entityType: 'order',
        entityId: orderId,
        details: `Order #${trackingNumber} for ${targetCustomer.fullName} — ${formatMoney(verifiedPricing.grandTotal, currency)}`,
        branchId,
      });

      pushToast('success', `Order #${trackingNumber} created successfully.`);
      onOrderCreated({
        ...orderPayload,
        createdAt: null,
        updatedAt: null,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create order.';
      setErrorMsg(msg);
      if (msg.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'orders');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl my-6 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
              {isStaffOrAdminMode ? 'Register New Laundry Order' : 'Submit Laundry Order — Noh Laundry'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Official ETB pricing is pulled live from Firestore and locked as a snapshot on your order.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Section 1: Customer & Branch */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Customer
                </label>
                {isStaffOrAdminMode && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickCustomer((v) => !v);
                      setCustomerId('');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {showQuickCustomer ? 'Select Existing' : 'Quick Register New'}
                  </button>
                )}
              </div>

              {isStaffOrAdminMode ? (
                showQuickCustomer ? (
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <input
                      type="text"
                      required
                      maxLength={120}
                      placeholder="Customer Full Name *"
                      value={qcFullName}
                      onChange={(e) => setQcFullName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="tel"
                      required
                      maxLength={32}
                      placeholder="Phone Number (e.g. +251 911 234567) *"
                      value={qcPhone}
                      onChange={(e) => setQcPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="Address (City / Sub-city)"
                      value={qcAddress}
                      onChange={(e) => setQcAddress(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <input
                      type="text"
                      placeholder="Search customer by name, phone, or ID..."
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                    <select
                      required
                      value={customerId}
                      onChange={(e) => setCustomerId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      <option value="">— Select Customer ({matchingCustomers.length}) —</option>
                      {matchingCustomers.map((c) => (
                        <option key={c.customerId} value={c.customerId}>
                          {c.fullName} · {c.phone} ({c.customerId})
                        </option>
                      ))}
                    </select>
                  </div>
                )
              ) : myCustomerProfile ? (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {myCustomerProfile.fullName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {myCustomerProfile.phone} · {myCustomerProfile.customerId}
                  </p>
                </div>
              ) : (
                <div className="p-3.5 rounded-lg bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-2.5">
                  <p className="text-xs font-medium text-blue-800 dark:text-blue-300">
                    Complete your contact info once to submit orders:
                  </p>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    placeholder="Your Full Name *"
                    value={qcFullName}
                    onChange={(e) => setQcFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="tel"
                    required
                    maxLength={32}
                    placeholder="Phone Number (e.g. 0911234567) *"
                    value={qcPhone}
                    onChange={(e) => setQcPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    maxLength={300}
                    placeholder="Address"
                    value={qcAddress}
                    onChange={(e) => setQcAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Noh Laundry Branch
                  </label>
                  <select
                    value={branchId}
                    disabled={isBranchLocked}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-70"
                  >
                    {activeBranches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Expected Pickup / Delivery
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={expectedDeliveryDate}
                    onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Laundry Service Tier
                </label>
                <select
                  required
                  value={selectedService?.serviceId || ''}
                  onChange={(e) => handleServiceChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {activeServices.map((s) => (
                    <option key={s.serviceId} value={s.serviceId}>
                      {s.name} ({s.priceMultiplier}× rate
                      {s.flatSurcharge > 0 ? ` + ${formatMoney(s.flatSurcharge, currency)}` : ''} ·{' '}
                      {s.expectedHours}h)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Clothing Items Builder */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Clothing Categories &amp; Automatic Price Calculation
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add multiple clothing categories. Unit prices are read-only from Super Admin catalog.
                </p>
              </div>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Clothing Category
              </button>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2.5">Clothing Category</th>
                    <th className="text-right font-semibold px-3 py-2.5 w-28">Quantity</th>
                    <th className="text-right font-semibold px-3 py-2.5 w-36">Unit Price</th>
                    <th className="text-right font-semibold px-3 py-2.5 w-36">Item Total</th>
                    <th className="w-10 px-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((row, idx) => {
                    const ct = activeClothingTypes.find((c) => c.typeId === row.clothingTypeId);
                    const unitPrice = round2(
                      (ct?.basePrice ?? 0) * (selectedService?.priceMultiplier ?? 1)
                    );
                    const lineTotal = round2(unitPrice * Math.max(0, row.quantity));

                    return (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <select
                            value={row.clothingTypeId}
                            onChange={(e) => updateRow(idx, { clothingTypeId: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                          >
                            {activeClothingTypes.map((c) => (
                              <option key={c.typeId} value={c.typeId}>
                                {c.name} ({formatMoney(c.basePrice, currency)})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={1}
                            max={500}
                            value={row.quantity}
                            onChange={(e) =>
                              updateRow(idx, { quantity: Math.max(1, Number(e.target.value) || 1) })
                            }
                            className="w-full px-2.5 py-1.5 text-sm text-right font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatMoney(unitPrice, currency)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatMoney(lineTotal, currency)}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            disabled={rows.length <= 1}
                            aria-label="Remove row"
                            className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Charges, Discount, Instructions & Grand Total */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-3">
              {isStaffOrAdminMode && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Extra Charges ({currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={extraCharges}
                      onChange={(e) => setExtraCharges(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Discount ({currency})
                      </label>
                      {selectedCustomer && selectedCustomer.loyaltyPoints > 0 && (
                        <button
                          type="button"
                          onClick={applyLoyaltyDiscount}
                          className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Use {selectedCustomer.loyaltyPoints} pts
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={discount}
                      onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Special Care Instructions
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  placeholder="E.g., Delicate fabric, starch collar lightly, oil stain on left sleeve..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Live Order Summary Preview */}
            <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 pb-2 border-b border-slate-200 dark:border-slate-800">
                <Calculator className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Order Summary Preview</span>
              </div>

              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>Branch</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {activeBranches.find((b) => b.branchId === branchId)?.name || 'Main Branch'}
                </span>
              </div>

              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Items Subtotal ({pricing.items.reduce((s, i) => s + i.quantity, 0)} pieces)
                </span>
                <span className="font-mono tabular-nums">
                  {formatMoney(pricing.subtotal, currency)}
                </span>
              </div>

              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>Service &amp; Additional Charges</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(pricing.additionalCharges, currency)}
                </span>
              </div>

              <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>Discount</span>
                <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  - {formatMoney(pricing.discount, currency)}
                </span>
              </div>

              <div className="flex justify-between items-baseline pt-3 border-t border-slate-200 dark:border-slate-800">
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Grand Total
                </span>
                <span className="text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                  {formatMoney(pricing.grandTotal, currency)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isStaffOrAdminMode
                  ? 'Order starts as Unpaid. Payments can be verified via Receipt Approval or recorded in Accounting.'
                  : 'After submitting, upload your Telebirr or bank transfer payment receipt from your dashboard for fast approval.'}
              </p>
            </div>
          </div>

          {/* Submit Bar */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || activeClothingTypes.length === 0 || activeServices.length === 0}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Validating & Saving...' : 'Confirm & Place Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
