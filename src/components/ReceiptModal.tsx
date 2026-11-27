import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Printer, Download, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BusinessSettings, LaundryOrder } from '../types';
import {
  exportReceiptToPDF,
  formatDateTime,
  formatMoney,
  getPaymentBadgeClasses,
  getStatusColorClasses,
} from '../lib/helpers';

interface ReceiptModalProps {
  order: LaundryOrder;
  settings: BusinessSettings | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ order, settings, onClose }) => {
  const { branches } = useApp();
  const branch = branches.find((b) => b.branchId === order.branchId);
  const currency = order.currencyCode || settings?.currencyCode || 'ETB';
  const businessName = settings?.businessName || 'Noh Laundry';
  const qrValue = JSON.stringify({
    brand: 'Noh Laundry',
    branch: branch?.name || order.branchId,
    tracking: order.trackingNumber,
    orderId: order.orderId,
    receipt: order.receiptNumber,
    total: order.grandTotal,
    currency,
  });

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = () => {
    exportReceiptToPDF(order, settings, branch?.name);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden my-6 print-only-container">
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
          <div>
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Official Noh Laundry Receipt
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {order.receiptNumber} · #{order.trackingNumber}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={handleDownloadPDF}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6 text-slate-900 dark:text-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-start gap-3">
              {settings?.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={businessName}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles className="w-6 h-6" />
                </div>
              )}
              <div className="space-y-0.5">
                <h2 className="font-display font-bold text-lg leading-tight">{businessName}</h2>
                {branch && (
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    Branch: {branch.name} ({branch.code})
                  </p>
                )}
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {branch?.address || settings?.address || 'Addis Ababa, Ethiopia'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {branch?.phone || settings?.phone || '+251 11 662 4890'} ·{' '}
                  {branch?.email || settings?.email || 'info@nohlaundry.et'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 self-end sm:self-auto">
              <div className="text-right">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Order Number
                </p>
                <p className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                  #{order.trackingNumber}
                </p>
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {order.receiptNumber}
                </p>
              </div>
              <div className="p-1.5 bg-white rounded-lg border border-slate-200">
                <QRCodeSVG value={qrValue} size={68} level="M" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-slate-500 dark:text-slate-400">Customer Details</p>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {order.customerName}
              </p>
              <p className="font-mono text-slate-600 dark:text-slate-300">{order.customerPhone}</p>
              <p className="text-slate-500 dark:text-slate-400">
                Customer ID: <span className="font-mono">{order.customerId}</span>
              </p>
            </div>

            <div className="space-y-1.5 sm:text-right">
              <p className="font-semibold text-slate-500 dark:text-slate-400">Order Details</p>
              <p>
                Order ID: <span className="font-mono font-semibold">{order.orderId}</span>
              </p>
              <p>
                Service: <span className="font-medium">{order.serviceName}</span>
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Registered: {formatDateTime(order.registrationDate)}
              </p>
              <p className="text-slate-600 dark:text-slate-400">
                Expected Pickup: {formatDateTime(order.expectedDeliveryDate)}
              </p>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-2.5">Clothing Category</th>
                  <th className="text-right font-semibold px-4 py-2.5">Qty</th>
                  <th className="text-right font-semibold px-4 py-2.5">Unit Price</th>
                  <th className="text-right font-semibold px-4 py-2.5">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {order.items.map((item, idx) => (
                  <tr key={`${item.clothingTypeId}-${idx}`}>
                    <td className="px-4 py-2.5 font-medium">{item.clothingTypeName}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {item.quantity}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatMoney(item.unitPrice, currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                      {formatMoney(item.lineTotal, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-6 pt-2">
            <div className="space-y-2 text-xs max-w-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusColorClasses(order.status)}`}
                >
                  {order.status}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${getPaymentBadgeClasses(order.paymentStatus)}`}
                >
                  {order.paymentStatus}
                </span>
              </div>
              {order.specialInstructions && (
                <p className="text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">Notes: </span>
                  {order.specialInstructions}
                </p>
              )}
              <p className="text-slate-500 dark:text-slate-400">
                Assigned Employee:{' '}
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {order.assignedStaffName || order.createdByName}
                </span>
              </p>
            </div>

            <div className="w-full sm:w-64 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(order.subtotal, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Additional Charges</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(order.additionalCharges, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400">
                <span>Discount</span>
                <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  - {formatMoney(order.discount, currency)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold pt-2 border-t border-slate-200 dark:border-slate-800">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(order.grandTotal, currency)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                <span>Amount Paid</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(order.amountPaid, currency)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-blue-700 dark:text-blue-400 pt-1">
                <span>Remaining Balance</span>
                <span className="font-mono tabular-nums">
                  {formatMoney(order.remainingBalance, currency)}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-center text-[11px] text-slate-500 dark:text-slate-400">
            Scan QR code to verify order #{order.trackingNumber}. Thank you for choosing Noh Laundry!
          </div>
        </div>
      </div>
    </div>
  );
};
