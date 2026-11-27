import React, { useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  X,
  Upload,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { DEFAULT_PAYMENT_INSTRUCTIONS, logActivity } from '../lib/bootstrap';
import { formatMoney, generateId, round2 } from '../lib/helpers';
import { LaundryOrder } from '../types';

interface PaymentReceiptUploadModalProps {
  order: LaundryOrder;
  onClose: () => void;
}

async function compressImageToDataUrl(file: File, maxDim = 1000, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not initialize image compressor.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('Failed to read selected image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to load file.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export const PaymentReceiptUploadModal: React.FC<PaymentReceiptUploadModalProps> = ({
  order,
  onClose,
}) => {
  const { firebaseUser, userAccount, settings, pushToast } = useApp();
  const currency = order.currencyCode || settings?.currencyCode || 'ETB';
  const paymentMethods = settings?.paymentMethods?.length
    ? settings.paymentMethods
    : ['Telebirr', 'CBE Bank Transfer', 'Awash Bank', 'Cash'];

  const [method, setMethod] = useState(paymentMethods[0]);
  const [paymentReference, setPaymentReference] = useState('');
  const [amount, setAmount] = useState(String(order.remainingBalance || order.grandTotal));
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    const selected = e.target.files?.[0];
    if (!selected) return;

    const isPdf = selected.type === 'application/pdf' || selected.name.toLowerCase().endsWith('.pdf');
    const isImage = selected.type.startsWith('image/');
    if (!isPdf && !isImage) {
      setErrorMsg('Please upload a JPG, PNG, WebP image or a PDF payment receipt.');
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setErrorMsg('File size must be under 5 MB.');
      return;
    }

    setFile(selected);
    if (isImage) {
      const objUrl = URL.createObjectURL(selected);
      setPreviewUrl(objUrl);
    } else {
      setPreviewUrl('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!firebaseUser || !userAccount) {
      setErrorMsg('Session expired. Please sign in again.');
      return;
    }
    if (!file) {
      setErrorMsg('Please attach your payment receipt image or PDF.');
      return;
    }
    if (!paymentReference.trim()) {
      setErrorMsg('Please enter your transaction / transfer reference number.');
      return;
    }
    const parsedAmount = round2(Number(amount));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Please enter a valid payment amount greater than zero.');
      return;
    }

    setSubmitting(true);
    try {
      const receiptId = generateId('PRCP');
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      const fileType: 'image' | 'pdf' = isPdf ? 'pdf' : 'image';
      let receiptFileUrl = '';

      // 1. Try Firebase Storage first
      try {
        const storagePath = `paymentReceipts/${order.branchId}/${order.orderId}/${receiptId}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const storageRef = ref(storage, storagePath);
        await uploadBytes(storageRef, file);
        receiptFileUrl = await getDownloadURL(storageRef);
      } catch {
        // 2. Fallback to compressed/validated DataURL so uploads succeed seamlessly
        if (isPdf) {
          const dataUrl = await readFileAsDataUrl(file);
          if (dataUrl.length > 420000) {
            throw new Error(
              'PDF is too large for direct upload (>300KB). Please upload a screenshot image (JPG/PNG) of your receipt instead.'
            );
          }
          receiptFileUrl = dataUrl;
        } else {
          let compressed = await compressImageToDataUrl(file, 960, 0.72);
          if (compressed.length > 420000) {
            compressed = await compressImageToDataUrl(file, 720, 0.55);
          }
          if (compressed.length > 420000) {
            throw new Error('Image is still too large. Please choose a smaller screenshot.');
          }
          receiptFileUrl = compressed;
        }
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'paymentReceipts', receiptId), {
        receiptId,
        orderId: order.orderId,
        trackingNumber: order.trackingNumber,
        branchId: order.branchId,
        customerId: order.customerId,
        customerUid: order.customerUid,
        customerName: order.customerName.slice(0, 120),
        amount: parsedAmount,
        method: method.slice(0, 60),
        paymentReference: paymentReference.trim().slice(0, 120),
        receiptFileUrl,
        receiptFileName: file.name.slice(0, 160),
        receiptFileType: fileType,
        notes: notes.trim().slice(0, 500),
        status: 'Payment Submitted',
        rejectionReason: '',
        reviewedByUid: '',
        reviewedByName: '',
        reviewedAt: '',
        currencyCode: currency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Update order payment status to Payment Submitted (customer never sets Paid directly)
      batch.update(doc(db, 'orders', order.orderId), {
        paymentStatus: 'Payment Submitted',
        status: order.status === 'Order Received' ? 'Payment Pending' : order.status,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Uploaded Payment Receipt',
        entityType: 'paymentReceipt',
        entityId: receiptId,
        details: `Order #${order.trackingNumber} — ${formatMoney(parsedAmount, currency)} via ${method} (Ref: ${paymentReference.trim()})`,
        branchId: order.branchId,
      });

      pushToast(
        'success',
        'Payment receipt submitted! Your branch administrator will verify it shortly.'
      );
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload payment receipt.';
      setErrorMsg(msg);
      if (msg.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'paymentReceipts');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-lg my-6 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-slate-100">
              Upload Payment Receipt
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              Order #{order.trackingNumber} · Balance Due:{' '}
              {formatMoney(order.remainingBalance, currency)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Payment Instructions Banner */}
          <div className="p-3.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
            <Info className="w-4 h-4 mt-0.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <div>
              <p className="font-semibold mb-0.5">Noh Laundry Payment Accounts</p>
              <p>{settings?.paymentInstructions || DEFAULT_PAYMENT_INSTRUCTIONS}</p>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Payment Method *
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                {paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Amount Paid ({currency}) *
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Transaction / Reference Number *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              placeholder="e.g. FT24319A8201 or Telebirr Ref #"
              className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Receipt File Dropzone */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Receipt Image or PDF *
            </label>
            <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-xl bg-slate-50 dark:bg-slate-950 cursor-pointer transition-colors">
              <Upload className="w-6 h-6 text-blue-600 dark:text-blue-400 mb-2" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {file ? file.name : 'Click to choose payment receipt (JPG, PNG, PDF)'}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Clear screenshot of your bank or Telebirr confirmation
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>

            {previewUrl && (
              <div className="mt-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-3">
                <img
                  src={previewUrl}
                  alt="Receipt preview"
                  className="w-16 h-16 rounded-md object-cover border border-slate-200 dark:border-slate-700"
                />
                <div className="text-xs min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                    Image ready to upload
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 truncate">{file?.name}</p>
                </div>
              </div>
            )}

            {file && !previewUrl && (
              <div className="mt-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2 text-xs">
                <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate font-medium">{file.name}</span>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notes (Optional)
            </label>
            <input
              type="text"
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any details for the branch admin verifying your transfer"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Uploading Receipt...' : 'Submit Receipt for Approval'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
