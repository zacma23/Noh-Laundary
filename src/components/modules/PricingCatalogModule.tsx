import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Plus, Edit3, Trash2, Power, X, Info } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { logActivity } from '../../lib/bootstrap';
import { formatMoney, generateId } from '../../lib/helpers';
import { ClothingType, LaundryService } from '../../types';

export const PricingCatalogModule: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    clothingTypes,
    laundryServices,
    settings,
    pushToast,
  } = useApp();
  const currency = settings?.currencyCode || 'ETB';

  const [tab, setTab] = useState<'clothing' | 'services'>('clothing');

  // Clothing Modal state
  const [showClothingModal, setShowClothingModal] = useState(false);
  const [editingClothing, setEditingClothing] = useState<ClothingType | null>(null);
  const [ctName, setCtName] = useState('');
  const [ctCategory, setCtCategory] = useState('Tops');
  const [ctPrice, setCtPrice] = useState<number>(50);
  const [ctOrder, setCtOrder] = useState<number>(17);
  const [ctDesc, setCtDesc] = useState('');

  // Service Modal state
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [editingService, setEditingService] = useState<LaundryService | null>(null);
  const [srvName, setSrvName] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvMultiplier, setSrvMultiplier] = useState<number>(1.0);
  const [srvSurcharge, setSrvSurcharge] = useState<number>(0);
  const [srvHours, setSrvHours] = useState<number>(48);
  const [srvExpress, setSrvExpress] = useState(false);

  const [saving, setSaving] = useState(false);

  const openClothingCreate = () => {
    setEditingClothing(null);
    setCtName('');
    setCtCategory('Tops');
    setCtPrice(60);
    setCtOrder(clothingTypes.length + 1);
    setCtDesc('');
    setShowClothingModal(true);
  };

  const openClothingEdit = (ct: ClothingType) => {
    setEditingClothing(ct);
    setCtName(ct.name);
    setCtCategory(ct.category);
    setCtPrice(ct.basePrice);
    setCtOrder(ct.sortOrder);
    setCtDesc(ct.description || '');
    setShowClothingModal(true);
  };

  const saveClothing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    setSaving(true);
    try {
      if (editingClothing) {
        await updateDoc(doc(db, 'clothingTypes', editingClothing.typeId), {
          name: ctName.trim().slice(0, 100),
          category: ctCategory.trim().slice(0, 60),
          basePrice: Math.max(0, Number(ctPrice) || 0),
          sortOrder: Math.max(0, Number(ctOrder) || 0),
          description: ctDesc.trim().slice(0, 300),
          updatedAt: serverTimestamp(),
        });
        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Updated Clothing Price',
          entityType: 'clothingType',
          entityId: editingClothing.typeId,
          details: `${ctName}: ${formatMoney(ctPrice, currency)}`,
        });
        pushToast('success', `${ctName} price updated.`);
      } else {
        const typeId = generateId('CT');
        await setDoc(doc(db, 'clothingTypes', typeId), {
          typeId,
          name: ctName.trim().slice(0, 100),
          category: ctCategory.trim().slice(0, 60),
          basePrice: Math.max(0, Number(ctPrice) || 0),
          isActive: true,
          sortOrder: Math.max(0, Number(ctOrder) || 0),
          description: ctDesc.trim().slice(0, 300),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Added Clothing Type',
          entityType: 'clothingType',
          entityId: typeId,
          details: `Added ${ctName} at ${formatMoney(ctPrice, currency)}`,
        });
        pushToast('success', `${ctName} added to catalog.`);
      }
      setShowClothingModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'clothingTypes');
    } finally {
      setSaving(false);
    }
  };

  const toggleClothingActive = async (ct: ClothingType) => {
    try {
      await updateDoc(doc(db, 'clothingTypes', ct.typeId), {
        isActive: !ct.isActive,
        updatedAt: serverTimestamp(),
      });
      pushToast('info', `${ct.name} ${ct.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `clothingTypes/${ct.typeId}`);
    }
  };

  const removeClothing = async (ct: ClothingType) => {
    try {
      await deleteDoc(doc(db, 'clothingTypes', ct.typeId));
      pushToast('info', `${ct.name} removed from catalog.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `clothingTypes/${ct.typeId}`);
    }
  };

  const openServiceCreate = () => {
    setEditingService(null);
    setSrvName('');
    setSrvDesc('');
    setSrvMultiplier(1.0);
    setSrvSurcharge(0);
    setSrvHours(48);
    setSrvExpress(false);
    setShowServiceModal(true);
  };

  const openServiceEdit = (s: LaundryService) => {
    setEditingService(s);
    setSrvName(s.name);
    setSrvDesc(s.description || '');
    setSrvMultiplier(s.priceMultiplier);
    setSrvSurcharge(s.flatSurcharge);
    setSrvHours(s.expectedHours);
    setSrvExpress(s.isExpress);
    setShowServiceModal(true);
  };

  const saveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    setSaving(true);
    try {
      if (editingService) {
        await updateDoc(doc(db, 'laundryServices', editingService.serviceId), {
          name: srvName.trim().slice(0, 100),
          description: srvDesc.trim().slice(0, 300),
          priceMultiplier: Math.min(10, Math.max(0.1, Number(srvMultiplier) || 1)),
          flatSurcharge: Math.max(0, Number(srvSurcharge) || 0),
          expectedHours: Math.min(720, Math.max(1, Number(srvHours) || 24)),
          isExpress: srvExpress,
          updatedAt: serverTimestamp(),
        });
        await logActivity({
          actorUid: firebaseUser.uid,
          actorName: userAccount.fullName,
          actorRole: userAccount.role,
          action: 'Updated Laundry Service',
          entityType: 'laundryService',
          entityId: editingService.serviceId,
          details: `${srvName} (${srvMultiplier}×, +${srvSurcharge} ${currency})`,
        });
        pushToast('success', `${srvName} updated.`);
      } else {
        const serviceId = generateId('SRV');
        await setDoc(doc(db, 'laundryServices', serviceId), {
          serviceId,
          name: srvName.trim().slice(0, 100),
          description: srvDesc.trim().slice(0, 300),
          priceMultiplier: Math.min(10, Math.max(0.1, Number(srvMultiplier) || 1)),
          flatSurcharge: Math.max(0, Number(srvSurcharge) || 0),
          expectedHours: Math.min(720, Math.max(1, Number(srvHours) || 24)),
          isExpress: srvExpress,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', `${srvName} service created.`);
      }
      setShowServiceModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'laundryServices');
    } finally {
      setSaving(false);
    }
  };

  const toggleServiceActive = async (s: LaundryService) => {
    try {
      await updateDoc(doc(db, 'laundryServices', s.serviceId), {
        isActive: !s.isActive,
        updatedAt: serverTimestamp(),
      });
      pushToast('info', `${s.name} ${s.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `laundryServices/${s.serviceId}`);
    }
  };

  const removeService = async (s: LaundryService) => {
    try {
      await deleteDoc(doc(db, 'laundryServices', s.serviceId));
      pushToast('info', `${s.name} deleted.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `laundryServices/${s.serviceId}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Clothing Prices &amp; Laundry Services
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Centralized Noh Laundry clothing categories and service prices synced across all
            branches.
          </p>
        </div>

        {isSuperAdmin && (
          <button
            type="button"
            onClick={tab === 'clothing' ? openClothingCreate : openServiceCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {tab === 'clothing' ? 'Add Clothing Type' : 'Add Laundry Service'}
          </button>
        )}
      </div>

      <div className="p-3.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-center gap-2.5 text-xs text-blue-800 dark:text-blue-300">
        <Info className="w-4 h-4 shrink-0" />
        <span>
          Historical order items retain their original locked unit price snapshot. Updating prices
          here only affects new orders created going forward.
        </span>
      </div>

      {/* Segmented Switch */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
        <button
          type="button"
          onClick={() => setTab('clothing')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            tab === 'clothing'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Clothing Types ({clothingTypes.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('services')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
            tab === 'services'
              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Laundry Services ({laundryServices.length})
        </button>
      </div>

      {tab === 'clothing' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Clothing Type</th>
                  <th className="text-left font-semibold px-4 py-3">Category</th>
                  <th className="text-right font-semibold px-4 py-3">Official Base Price</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {clothingTypes.map((ct) => (
                  <tr
                    key={ct.typeId}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{ct.name}</p>
                      {ct.description && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ct.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{ct.category}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(ct.basePrice, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-medium ${
                          ct.isActive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {ct.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openClothingEdit(ct)}
                          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Edit Price"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleClothingActive(ct)}
                          className="p-1.5 rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 cursor-pointer"
                          title={ct.isActive ? 'Deactivate' : 'Activate'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeClothing(ct)}
                          className="p-1.5 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {laundryServices.map((s) => (
            <div
              key={s.serviceId}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                      {s.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {s.isExpress ? 'Express Tier' : 'Standard Tier'} ·{' '}
                      {s.isActive ? 'Active' : 'Inactive'}
                    </p>
                  </div>
                </div>
                {s.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{s.description}</p>
                )}

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Rate</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {s.priceMultiplier}×
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Surcharge</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {formatMoney(s.flatSurcharge, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Turnaround</p>
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {s.expectedHours}h
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => openServiceEdit(s)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void toggleServiceActive(s)}
                  className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 rounded-md cursor-pointer"
                >
                  {s.isActive ? 'Disable' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => void removeService(s)}
                  className="p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Clothing Modal */}
      {showClothingModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editingClothing ? `Edit ${editingClothing.name}` : 'Add Clothing Type'}
              </h3>
              <button
                type="button"
                onClick={() => setShowClothingModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={saveClothing} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Clothing Name *</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={ctName}
                  onChange={(e) => setCtName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Category *</label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={ctCategory}
                    onChange={(e) => setCtCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Base Price ({currency}) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.5"
                    value={ctPrice}
                    onChange={(e) => setCtPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Description</label>
                <input
                  type="text"
                  maxLength={300}
                  value={ctDesc}
                  onChange={(e) => setCtDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowClothingModal(false)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Service Modal */}
      {showServiceModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">
                {editingService ? `Edit ${editingService.name}` : 'Add Laundry Service'}
              </h3>
              <button
                type="button"
                onClick={() => setShowServiceModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={saveService} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Service Name *</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Description</label>
                <input
                  type="text"
                  maxLength={300}
                  value={srvDesc}
                  onChange={(e) => setSrvDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Multiplier *</label>
                  <input
                    type="number"
                    required
                    min={0.1}
                    max={10}
                    step="0.05"
                    value={srvMultiplier}
                    onChange={(e) => setSrvMultiplier(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Surcharge</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={srvSurcharge}
                    onChange={(e) => setSrvSurcharge(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Hours *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={720}
                    value={srvHours}
                    onChange={(e) => setSrvHours(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={srvExpress}
                  onChange={(e) => setSrvExpress(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Mark as Express / Priority Service
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowServiceModal(false)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Service'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
