import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  User,
  ShoppingBag,
  ArrowRight,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatDateOnly,
  formatMoney,
  getPaymentBadgeClasses,
  getStatusColorClasses,
} from '../lib/helpers';
import { searchCustomersDataset, searchOrdersDataset } from '../lib/searchEngine';
import { Customer, LaundryOrder } from '../types';

interface GlobalSearchBarProps {
  onSelectCustomer: (customer: Customer) => void;
  onSelectOrder: (order: LaundryOrder) => void;
  onOpenAdvancedSearch: (initialQuery: string) => void;
}

export const GlobalSearchBar: React.FC<GlobalSearchBarProps> = ({
  onSelectCustomer,
  onSelectOrder,
  onOpenAdvancedSearch,
}) => {
  const {
    branches,
    filteredCustomers,
    filteredOrders,
    filteredPayments,
    filteredPaymentReceipts,
    filteredStaffList,
    settings,
  } = useApp();

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const currency = settings?.currencyCode || 'ETB';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const results = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return null;

    const dataset = {
      branches,
      customers: filteredCustomers,
      orders: filteredOrders,
      payments: filteredPayments,
      paymentReceipts: filteredPaymentReceipts,
      staffList: filteredStaffList,
    };

    const custSearch = searchCustomersDataset(dataset, { query: q, limit: 5 });
    const ordSearch = searchOrdersDataset(dataset, { query: q, limit: 6 });

    return {
      customers: custSearch.items,
      totalCustomers: custSearch.totalMatched,
      orders: ordSearch.items,
      totalOrders: ordSearch.totalMatched,
    };
  }, [
    query,
    branches,
    filteredCustomers,
    filteredOrders,
    filteredPayments,
    filteredPaymentReceipts,
    filteredStaffList,
  ]);

  const handleOpenCustomer = (customerId: string) => {
    const found = filteredCustomers.find((c) => c.customerId === customerId);
    if (found) {
      setOpen(false);
      onSelectCustomer(found);
    }
  };

  const handleOpenOrder = (orderId: string) => {
    const found = filteredOrders.find((o) => o.orderId === orderId);
    if (found) {
      setOpen(false);
      onSelectOrder(found);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'Enter' && query.trim()) {
      setOpen(false);
      onOpenAdvancedSearch(query.trim());
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1 max-w-md hidden md:block">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Search customer, phone, ID, or order #..."
          aria-label="Global customer and order search"
          className="w-full pl-8 pr-16 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-blue-500 focus:outline-none rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenAdvancedSearch(query.trim());
            }}
            title="Open Advanced Search & Filters"
            className="p-1 rounded text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Autocomplete Dropdown */}
      {open && query.trim().length >= 2 && results && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50">
          {results.totalCustomers === 0 && results.totalOrders === 0 ? (
            <div className="p-4 text-center space-y-2">
              <p className="text-xs text-slate-500">
                No customers or orders matched <span className="font-semibold">"{query.trim()}"</span>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenAdvancedSearch(query.trim());
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Try Advanced Filters
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="max-h-[70vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {/* Customers Group */}
              {results.customers.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Customers ({results.totalCustomers})</span>
                  </div>
                  {results.customers.map((c) => (
                    <button
                      key={c.customerId}
                      type="button"
                      onClick={() => handleOpenCustomer(c.customerId)}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                          <User className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {c.fullName}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 truncate">
                            {c.phone} · {c.customerId} · {c.branchName}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {c.totalOrders} ord
                        </p>
                        {c.outstandingBalance > 0 && (
                          <p className="text-[10px] font-mono text-rose-600 dark:text-rose-400">
                            Due {formatMoney(c.outstandingBalance, currency)}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Orders Group */}
              {results.orders.length > 0 && (
                <div className="p-2">
                  <div className="px-2 py-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Laundry Orders ({results.totalOrders})</span>
                  </div>
                  {results.orders.map((o) => (
                    <button
                      key={o.orderId}
                      type="button"
                      onClick={() => handleOpenOrder(o.orderId)}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/80 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                          <ShoppingBag className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            <span className="font-mono text-blue-700 dark:text-blue-400">
                              #{o.trackingNumber}
                            </span>{' '}
                            · {o.customerName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {o.branchName} · {formatDateOnly(o.registrationDate)} ·{' '}
                            <span className="font-mono">{formatMoney(o.grandTotal, o.currencyCode)}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getStatusColorClasses(
                            o.status
                          )}`}
                        >
                          {o.status}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getPaymentBadgeClasses(
                            o.paymentStatus
                          )}`}
                        >
                          {o.paymentStatus}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Footer Action */}
              <div className="p-2 bg-slate-50 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenAdvancedSearch(query.trim());
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg cursor-pointer"
                >
                  Open full Smart Search results for "{query.trim()}"
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
