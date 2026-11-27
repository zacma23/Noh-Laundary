import React, { useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Plus,
  Download,
  Printer,
  CreditCard,
  Receipt,
  X,
  AlertCircle,
  Trash2,
  FileCheck2,
  Eye,
  CheckCircle2,
  XCircle,
  FileText,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { createNotification, logActivity } from '../../lib/bootstrap';
import {
  exportBranchPerformanceReport,
  exportClothingCategorySalesReport,
  exportCustomersReport,
  exportEmployeePerformanceReport,
  exportFinancialReportToExcel,
  exportFinancialReportToPDF,
  exportOrdersToExcel,
  exportOrdersToPDF,
  exportOutstandingPaymentsReport,
  exportPaymentsOnlyReport,
  formatDateTime,
  formatMoney,
  generateId,
  getPaymentBadgeClasses,
  round2,
  toIsoDate,
} from '../../lib/helpers';
import {
  EXPENSE_CATEGORIES,
  LaundryOrder,
  PaymentReceiptSubmission,
  PaymentStatus,
  PaymentType,
} from '../../types';

interface PaymentsAccountingModuleProps {
  onOpenReceipt: (order: LaundryOrder) => void;
}

export const PaymentsAccountingModule: React.FC<PaymentsAccountingModuleProps> = ({
  onOpenReceipt,
}) => {
  const {
    firebaseUser,
    userAccount,
    isSuperAdmin,
    isBranchAdmin,
    filteredOrders,
    filteredCustomers,
    filteredPayments,
    filteredPaymentReceipts,
    filteredExpenses,
    filteredStaffList,
    pendingReceiptsCount,
    branches,
    settings,
    selectedBranchId,
    pushToast,
  } = useApp();

  const currency = settings?.currencyCode || 'ETB';
  const paymentMethods = settings?.paymentMethods || ['Telebirr', 'CBE Bank Transfer', 'Cash'];

  const [subTab, setSubTab] = useState<'receipts' | 'balances' | 'ledger' | 'expenses' | 'reports'>(
    pendingReceiptsCount > 0 ? 'receipts' : 'balances'
  );
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all'>('monthly');
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');

  // Receipt review modal
  const [reviewReceipt, setReviewReceipt] = useState<PaymentReceiptSubmission | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Record Payment / Refund Modal
  const [payOrder, setPayOrder] = useState<LaundryOrder | null>(null);
  const [payType, setPayType] = useState<PaymentType>('payment');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<string>(paymentMethods[0] || 'Cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payDate, setPayDate] = useState(() => toIsoDate(new Date()));
  const [payError, setPayError] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // Add Expense Modal
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expCategory, setExpCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expMethod, setExpMethod] = useState<string>(paymentMethods[0] || 'Cash');
  const [expVendor, setExpVendor] = useState('');
  const [expDate, setExpDate] = useState(() => toIsoDate(new Date()));
  const [expBranchId, setExpBranchId] = useState(
    selectedBranchId !== 'all' ? selectedBranchId : branches[0]?.branchId || 'branch_main'
  );
  const [savingExp, setSavingExp] = useState(false);

  // Receipt verification actions
  const markUnderVerification = async (rec: PaymentReceiptSubmission) => {
    if (!firebaseUser || !userAccount) return;
    setReviewBusy(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'paymentReceipts', rec.receiptId), {
        status: 'Under Verification',
        reviewedByUid: firebaseUser.uid,
        reviewedByName: userAccount.fullName.slice(0, 120),
        reviewedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'orders', rec.orderId), {
        paymentStatus: 'Under Verification',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      if (reviewReceipt?.receiptId === rec.receiptId) {
        setReviewReceipt({ ...rec, status: 'Under Verification' });
      }
      pushToast('info', `Receipt #${rec.paymentReference} marked Under Verification.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `paymentReceipts/${rec.receiptId}`);
    } finally {
      setReviewBusy(false);
    }
  };

  const approveReceipt = async (rec: PaymentReceiptSubmission) => {
    if (!firebaseUser || !userAccount) return;
    setReviewBusy(true);
    try {
      const orderRef = doc(db, 'orders', rec.orderId);
      const orderSnap = await getDoc(orderRef);
      if (!orderSnap.exists()) {
        pushToast('error', 'Linked laundry order could not be found.');
        setReviewBusy(false);
        return;
      }
      const order = orderSnap.data() as LaundryOrder;
      const nowIso = new Date().toISOString();
      const paymentId = generateId('PAY');

      const appliedAmount = round2(Math.min(rec.amount, Math.max(order.remainingBalance, rec.amount)));
      const newAmountPaid = round2(Math.min(order.grandTotal, order.amountPaid + appliedAmount));
      const newRemaining = round2(Math.max(0, order.grandTotal - newAmountPaid));
      const newPaymentStatus: PaymentStatus =
        newRemaining <= 0.01 ? 'Approved / Paid' : 'Partially Paid';

      const shouldAdvanceStatus =
        order.status === 'Order Received' || order.status === 'Payment Pending';
      const nextStatus = shouldAdvanceStatus ? ('Payment Verified' as const) : order.status;
      const nextHistory = shouldAdvanceStatus
        ? [
            ...order.statusHistory,
            {
              previousStatus: order.status,
              status: 'Payment Verified' as const,
              timestamp: nowIso,
              updatedByUid: firebaseUser.uid,
              updatedByName: userAccount.fullName.slice(0, 120),
              note: `Payment receipt approved (${rec.method}, Ref: ${rec.paymentReference})`,
            },
          ].slice(-25)
        : order.statusHistory;

      const batch = writeBatch(db);
      // 1. Update receipt status -> Approved
      batch.update(doc(db, 'paymentReceipts', rec.receiptId), {
        status: 'Approved',
        rejectionReason: '',
        reviewedByUid: firebaseUser.uid,
        reviewedByName: userAccount.fullName.slice(0, 120),
        reviewedAt: nowIso,
        updatedAt: serverTimestamp(),
      });

      // 2. Append-only immutable payment record
      batch.set(doc(db, 'payments', paymentId), {
        paymentId,
        receiptNumber: order.receiptNumber,
        orderId: order.orderId,
        trackingNumber: order.trackingNumber,
        branchId: order.branchId,
        customerId: order.customerId,
        customerUid: order.customerUid,
        customerName: order.customerName,
        amount: rec.amount,
        type: 'payment',
        method: rec.method,
        referenceNumber: rec.paymentReference.slice(0, 100),
        notes: `Approved customer receipt ${rec.receiptId}`,
        recordedByUid: firebaseUser.uid,
        recordedByName: userAccount.fullName.slice(0, 120),
        recordedByRole: userAccount.role,
        currencyCode: rec.currencyCode || currency,
        paymentDate: toIsoDate(new Date()),
        createdAt: serverTimestamp(),
      });

      // 3. Update order payment + status
      batch.update(orderRef, {
        amountPaid: newAmountPaid,
        remainingBalance: newRemaining,
        paymentStatus: newPaymentStatus,
        status: nextStatus,
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });

      // 4. Update customer totalSpent & loyaltyPoints
      const custRef = doc(db, 'customers', order.customerId);
      const custSnap = await getDoc(custRef);
      if (custSnap.exists()) {
        const cust = custSnap.data();
        const ptsPer100 = settings?.loyaltyPointsPer100 ?? 5;
        const deltaPts = Math.floor((rec.amount / 100) * ptsPer100);
        batch.update(custRef, {
          totalSpent: round2((cust.totalSpent || 0) + rec.amount),
          loyaltyPoints: Math.max(0, (cust.loyaltyPoints || 0) + deltaPts),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      await createNotification({
        recipientUid: order.customerUid,
        customerId: order.customerId,
        customerPhone: order.customerPhone,
        branchId: order.branchId,
        orderId: order.orderId,
        trackingNumber: order.trackingNumber,
        eventType: 'payment_confirmed',
        title: `Payment Approved — #${order.trackingNumber}`,
        message: `Your payment of ${formatMoney(rec.amount, currency)} (${rec.method}, Ref: ${rec.paymentReference}) has been approved! Remaining balance: ${formatMoney(newRemaining, currency)}.`,
      });

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Approved Payment Receipt',
        entityType: 'paymentReceipt',
        entityId: rec.receiptId,
        details: `Approved ${formatMoney(rec.amount, currency)} for #${order.trackingNumber} (Ref: ${rec.paymentReference})`,
        branchId: order.branchId,
      });

      pushToast('success', `Payment receipt approved and order #${order.trackingNumber} updated.`);
      setReviewReceipt(null);
      setRejectionReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'paymentReceipts');
    } finally {
      setReviewBusy(false);
    }
  };

  const rejectReceipt = async (rec: PaymentReceiptSubmission) => {
    if (!firebaseUser || !userAccount) return;
    const cleanReason = rejectionReason.trim();
    if (!cleanReason) {
      pushToast('error', 'Please enter a rejection reason so the customer knows what to fix.');
      return;
    }

    setReviewBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const batch = writeBatch(db);
      batch.update(doc(db, 'paymentReceipts', rec.receiptId), {
        status: 'Rejected',
        rejectionReason: cleanReason.slice(0, 500),
        reviewedByUid: firebaseUser.uid,
        reviewedByName: userAccount.fullName.slice(0, 120),
        reviewedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'orders', rec.orderId), {
        paymentStatus: 'Rejected',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      await createNotification({
        recipientUid: rec.customerUid,
        customerId: rec.customerId,
        branchId: rec.branchId,
        orderId: rec.orderId,
        trackingNumber: rec.trackingNumber,
        eventType: 'payment_rejected',
        title: `Payment Receipt Rejected — #${rec.trackingNumber}`,
        message: `Your uploaded payment receipt (Ref: ${rec.paymentReference}) was rejected. Reason: ${cleanReason}. Please upload a clear payment receipt.`,
      });

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Rejected Payment Receipt',
        entityType: 'paymentReceipt',
        entityId: rec.receiptId,
        details: `Rejected receipt for #${rec.trackingNumber}: ${cleanReason}`,
        branchId: rec.branchId,
      });

      pushToast('info', 'Receipt rejected and customer notified.');
      setReviewReceipt(null);
      setRejectionReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `paymentReceipts/${rec.receiptId}`);
    } finally {
      setReviewBusy(false);
    }
  };

  const openPaymentModal = (order: LaundryOrder, type: PaymentType = 'payment') => {
    setPayOrder(order);
    setPayType(type);
    setPayAmount(type === 'payment' ? order.remainingBalance : order.amountPaid);
    setPayMethod(paymentMethods[0] || 'Cash');
    setPayRef('');
    setPayNotes('');
    setPayDate(toIsoDate(new Date()));
    setPayError('');
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payOrder || !firebaseUser || !userAccount) return;
    setPayError('');

    const amt = round2(Number(payAmount) || 0);
    if (amt <= 0) {
      setPayError('Amount must be greater than zero.');
      return;
    }

    if (payType === 'payment' && amt > round2(payOrder.remainingBalance + 0.01)) {
      setPayError(
        `Payment exceeds remaining balance (${formatMoney(payOrder.remainingBalance, currency)}).`
      );
      return;
    }

    if (payType === 'refund' && amt > round2(payOrder.amountPaid + 0.01)) {
      setPayError(`Refund exceeds amount paid (${formatMoney(payOrder.amountPaid, currency)}).`);
      return;
    }

    setSubmittingPay(true);
    try {
      const paymentId = generateId(payType === 'payment' ? 'PAY' : 'RFD');
      const newAmountPaid =
        payType === 'payment'
          ? round2(payOrder.amountPaid + amt)
          : round2(Math.max(0, payOrder.amountPaid - amt));
      const newRemaining = round2(Math.max(0, payOrder.grandTotal - newAmountPaid));

      let newPaymentStatus: PaymentStatus = 'Unpaid';
      if (payType === 'refund' && newAmountPaid <= 0) {
        newPaymentStatus = 'Refunded';
      } else if (newRemaining <= 0.01 && newAmountPaid > 0) {
        newPaymentStatus = 'Approved / Paid';
      } else if (newAmountPaid > 0) {
        newPaymentStatus = 'Partially Paid';
      }

      const shouldAdvanceStatus =
        payType === 'payment' &&
        (payOrder.status === 'Order Received' || payOrder.status === 'Payment Pending');
      const nowIso = new Date().toISOString();
      const nextStatus = shouldAdvanceStatus ? ('Payment Verified' as const) : payOrder.status;
      const nextHistory = shouldAdvanceStatus
        ? [
            ...payOrder.statusHistory,
            {
              previousStatus: payOrder.status,
              status: 'Payment Verified' as const,
              timestamp: nowIso,
              updatedByUid: firebaseUser.uid,
              updatedByName: userAccount.fullName.slice(0, 120),
              note: `Payment recorded via ${payMethod}`,
            },
          ].slice(-25)
        : payOrder.statusHistory;

      const batch = writeBatch(db);
      batch.set(doc(db, 'payments', paymentId), {
        paymentId,
        receiptNumber: payOrder.receiptNumber,
        orderId: payOrder.orderId,
        trackingNumber: payOrder.trackingNumber,
        branchId: payOrder.branchId,
        customerId: payOrder.customerId,
        customerUid: payOrder.customerUid,
        customerName: payOrder.customerName,
        amount: amt,
        type: payType,
        method: payMethod,
        referenceNumber: payRef.trim().slice(0, 100),
        notes: payNotes.trim().slice(0, 500),
        recordedByUid: firebaseUser.uid,
        recordedByName: userAccount.fullName.slice(0, 120),
        recordedByRole: userAccount.role,
        currencyCode: payOrder.currencyCode || currency,
        paymentDate: payDate,
        createdAt: serverTimestamp(),
      });

      batch.update(doc(db, 'orders', payOrder.orderId), {
        amountPaid: newAmountPaid,
        remainingBalance: newRemaining,
        paymentStatus: newPaymentStatus,
        status: nextStatus,
        statusHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });

      const custRef = doc(db, 'customers', payOrder.customerId);
      const custSnap = await getDoc(custRef);
      if (custSnap.exists()) {
        const cust = custSnap.data();
        const deltaSpend = payType === 'payment' ? amt : -amt;
        const ptsPer100 = settings?.loyaltyPointsPer100 ?? 5;
        const deltaPts = payType === 'payment' ? Math.floor((amt / 100) * ptsPer100) : 0;
        batch.update(custRef, {
          totalSpent: round2(Math.max(0, (cust.totalSpent || 0) + deltaSpend)),
          loyaltyPoints: Math.max(0, (cust.loyaltyPoints || 0) + deltaPts),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      await createNotification({
        recipientUid: payOrder.customerUid,
        customerId: payOrder.customerId,
        customerPhone: payOrder.customerPhone,
        branchId: payOrder.branchId,
        orderId: payOrder.orderId,
        trackingNumber: payOrder.trackingNumber,
        eventType: 'payment_confirmed',
        title:
          payType === 'payment'
            ? `Payment Confirmed — #${payOrder.trackingNumber}`
            : `Refund Issued — #${payOrder.trackingNumber}`,
        message:
          payType === 'payment'
            ? `Received ${formatMoney(amt, currency)} via ${payMethod}. Remaining balance: ${formatMoney(newRemaining, currency)}.`
            : `Refund of ${formatMoney(amt, currency)} issued via ${payMethod}.`,
      });

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: payType === 'payment' ? 'Recorded Payment' : 'Recorded Refund',
        entityType: 'payment',
        entityId: paymentId,
        details: `#${payOrder.trackingNumber}: ${formatMoney(amt, currency)} via ${payMethod} (${newPaymentStatus})`,
        branchId: payOrder.branchId,
      });

      pushToast(
        'success',
        `${payType === 'payment' ? 'Payment' : 'Refund'} of ${formatMoney(amt, currency)} recorded.`
      );
      setPayOrder(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'payments');
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    if (expAmount <= 0 || !expDesc.trim()) return;
    setSavingExp(true);
    try {
      const expenseId = generateId('EXP');
      const targetBranch = isBranchAdmin && !isSuperAdmin ? userAccount.branchId || 'branch_main' : expBranchId;
      await setDoc(doc(db, 'expenses', expenseId), {
        expenseId,
        branchId: targetBranch,
        category: expCategory,
        description: expDesc.trim().slice(0, 300),
        amount: round2(Number(expAmount)),
        paymentMethod: expMethod,
        vendor: expVendor.trim().slice(0, 120),
        expenseDate: expDate,
        recordedByUid: firebaseUser.uid,
        recordedByName: userAccount.fullName.slice(0, 120),
        currencyCode: currency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await logActivity({
        actorUid: firebaseUser.uid,
        actorName: userAccount.fullName,
        actorRole: userAccount.role,
        action: 'Recorded Operating Expense',
        entityType: 'expense',
        entityId: expenseId,
        details: `${expCategory}: ${expDesc} — ${formatMoney(expAmount, currency)}`,
        branchId: targetBranch,
      });

      pushToast('success', 'Expense recorded.');
      setShowExpenseModal(false);
      setExpDesc('');
      setExpAmount(0);
      setExpVendor('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'expenses');
    } finally {
      setSavingExp(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    try {
      await deleteDoc(doc(db, 'expenses', expenseId));
      pushToast('info', 'Expense entry deleted.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `expenses/${expenseId}`);
    }
  };

  // Report date range filtering
  const reportData = useMemo(() => {
    const now = new Date();
    const today = toIsoDate(now);
    const weekAgo = toIsoDate(new Date(now.getTime() - 6 * 86400000));
    const monthPrefix = today.slice(0, 7);

    const matchDate = (d: string) => {
      const clean = d.slice(0, 10);
      if (reportDateFrom || reportDateTo) {
        if (reportDateFrom && clean < reportDateFrom) return false;
        if (reportDateTo && clean > reportDateTo) return false;
        return true;
      }
      if (reportPeriod === 'daily') return clean === today;
      if (reportPeriod === 'weekly') return clean >= weekAgo && clean <= today;
      if (reportPeriod === 'monthly') return clean.startsWith(monthPrefix);
      return true;
    };

    const periodPayments = filteredPayments.filter((p) => matchDate(p.paymentDate));
    const periodExpenses = filteredExpenses.filter((e) => matchDate(e.expenseDate));
    const periodOrders = filteredOrders.filter((o) => matchDate(o.registrationDate));

    const grossCollections = round2(
      periodPayments.filter((p) => p.type === 'payment').reduce((s, p) => s + p.amount, 0)
    );
    const refunds = round2(
      periodPayments.filter((p) => p.type === 'refund').reduce((s, p) => s + p.amount, 0)
    );
    const netRevenue = round2(grossCollections - refunds);
    const totalExpenses = round2(periodExpenses.reduce((s, e) => s + e.amount, 0));
    const netProfit = round2(netRevenue - totalExpenses);

    const label =
      reportDateFrom || reportDateTo
        ? `${reportDateFrom || 'Start'} to ${reportDateTo || 'Today'}`
        : reportPeriod === 'daily'
          ? `Daily (${today})`
          : reportPeriod === 'weekly'
            ? `Weekly (${weekAgo} to ${today})`
            : reportPeriod === 'monthly'
              ? `Monthly (${now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })})`
              : 'All Time';

    return {
      label,
      periodPayments,
      periodExpenses,
      periodOrders,
      grossCollections,
      refunds,
      netRevenue,
      totalExpenses,
      netProfit,
    };
  }, [filteredPayments, filteredExpenses, filteredOrders, reportPeriod, reportDateFrom, reportDateTo]);

  const activeOrdersForBilling = useMemo(
    () => filteredOrders.filter((o) => o.status !== 'Cancelled'),
    [filteredOrders]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Payments, Receipt Verification &amp; Reports
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Approve customer payment receipts, record branch collections, track expenses, and export all 8 reports.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowExpenseModal(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Record Expense
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
        {(
          [
            ['receipts', `Receipt Verification (${pendingReceiptsCount} pending)`],
            ['balances', `Order Balances (${activeOrdersForBilling.length})`],
            ['ledger', `Payment Ledger (${filteredPayments.length})`],
            ['expenses', `Expenses (${filteredExpenses.length})`],
            ['reports', 'All 8 Reports & Exports'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subTab === id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Customer Payment Receipt Verification */}
      {subTab === 'receipts' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <FileCheck2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              Inspect uploaded Telebirr and bank transfer receipts before approving payments. Approving a receipt automatically logs the payment ledger entry and advances the order to Payment Verified.
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Order # / Submitted</th>
                  <th className="text-left font-semibold px-4 py-3">Customer</th>
                  <th className="text-left font-semibold px-4 py-3">Method &amp; Reference</th>
                  <th className="text-right font-semibold px-4 py-3">Amount</th>
                  <th className="text-left font-semibold px-4 py-3">Review Status</th>
                  <th className="text-right font-semibold px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPaymentReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No customer payment receipts uploaded yet.
                    </td>
                  </tr>
                ) : (
                  filteredPaymentReceipts.map((rec) => (
                    <tr
                      key={rec.receiptId}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                          #{rec.trackingNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rec.createdAt?.toDate
                            ? formatDateTime(rec.createdAt.toDate().toISOString())
                            : 'Just now'}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {rec.customerName}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{rec.method}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          Ref: {rec.paymentReference}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatMoney(rec.amount, rec.currencyCode)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getPaymentBadgeClasses(rec.status)}`}
                        >
                          {rec.status}
                        </span>
                        {rec.rejectionReason && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 max-w-[200px] truncate">
                            {rec.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setReviewReceipt(rec);
                            setRejectionReason(rec.rejectionReason || '');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {rec.status === 'Approved' || rec.status === 'Rejected'
                            ? 'Inspect'
                            : 'Review Receipt'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Order Balances & Manual Collections */}
      {subTab === 'balances' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Order #</th>
                  <th className="text-left font-semibold px-4 py-3">Customer</th>
                  <th className="text-right font-semibold px-4 py-3">Grand Total</th>
                  <th className="text-right font-semibold px-4 py-3">Paid</th>
                  <th className="text-right font-semibold px-4 py-3">Remaining</th>
                  <th className="text-left font-semibold px-4 py-3">Payment Status</th>
                  <th className="text-right font-semibold px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {activeOrdersForBilling.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No orders available for billing.
                    </td>
                  </tr>
                ) : (
                  activeOrdersForBilling.map((o) => (
                    <tr
                      key={o.orderId}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-blue-700 dark:text-blue-400">
                        #{o.trackingNumber}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {o.customerName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">{o.customerPhone}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatMoney(o.grandTotal, o.currencyCode)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatMoney(o.amountPaid, o.currencyCode)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                        {formatMoney(o.remainingBalance, o.currencyCode)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getPaymentBadgeClasses(o.paymentStatus)}`}
                        >
                          {o.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {o.remainingBalance > 0 && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(o, 'payment')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                            >
                              <CreditCard className="w-3 h-3" />
                              Pay
                            </button>
                          )}
                          {o.amountPaid > 0 && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(o, 'refund')}
                              className="px-2 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-md cursor-pointer"
                            >
                              Refund
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(o)}
                            className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                            title="View Receipt"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Append-Only Payment Ledger */}
      {subTab === 'ledger' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            Immutable audit ledger — financial entries cannot be edited or deleted once recorded.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Date</th>
                  <th className="text-left font-semibold px-4 py-3">Payment ID</th>
                  <th className="text-left font-semibold px-4 py-3">Order</th>
                  <th className="text-left font-semibold px-4 py-3">Customer</th>
                  <th className="text-left font-semibold px-4 py-3">Type · Method</th>
                  <th className="text-right font-semibold px-4 py-3">Amount</th>
                  <th className="text-left font-semibold px-4 py-3">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No financial transactions recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="px-4 py-3 font-mono">{p.paymentDate}</td>
                      <td className="px-4 py-3 font-mono font-semibold">{p.paymentId}</td>
                      <td className="px-4 py-3 font-mono text-blue-700 dark:text-blue-400">
                        #{p.trackingNumber}
                      </td>
                      <td className="px-4 py-3">{p.customerName}</td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            p.type === 'refund'
                              ? 'font-semibold text-rose-600 dark:text-rose-400'
                              : 'font-semibold text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {p.type === 'refund' ? 'Refund' : 'Payment'}
                        </span>{' '}
                        · {p.method}
                        {p.referenceNumber ? ` (${p.referenceNumber})` : ''}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          p.type === 'refund'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {p.type === 'refund' ? '- ' : '+ '}
                        {formatMoney(p.amount, p.currencyCode)}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                        {p.recordedByName}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Operating Expenses */}
      {subTab === 'expenses' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="text-left font-semibold px-4 py-3">Date</th>
                  <th className="text-left font-semibold px-4 py-3">Category</th>
                  <th className="text-left font-semibold px-4 py-3">Description &amp; Vendor</th>
                  <th className="text-left font-semibold px-4 py-3">Method</th>
                  <th className="text-right font-semibold px-4 py-3">Amount</th>
                  <th className="text-left font-semibold px-4 py-3">Recorded By</th>
                  {isSuperAdmin && <th className="text-right font-semibold px-4 py-3">Delete</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No operating expenses logged yet.
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((e) => (
                    <tr key={e.expenseId}>
                      <td className="px-4 py-3 font-mono">{e.expenseDate}</td>
                      <td className="px-4 py-3 font-medium">{e.category}</td>
                      <td className="px-4 py-3">
                        <p className="text-slate-900 dark:text-slate-100">{e.description}</p>
                        {e.vendor && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Vendor: {e.vendor}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">{e.paymentMethod}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                        {formatMoney(e.amount, e.currencyCode)}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                        {e.recordedByName}
                      </td>
                      {isSuperAdmin && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleDeleteExpense(e.expenseId)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: All 8 Downloadable Reports & P&L Statement */}
      {subTab === 'reports' && (
        <div className="space-y-5 print-only-container">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
                {(['daily', 'weekly', 'monthly', 'all'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setReportPeriod(p);
                      setReportDateFrom('');
                      setReportDateTo('');
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold capitalize rounded-md cursor-pointer ${
                      reportPeriod === p && !reportDateFrom && !reportDateTo
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <input
                type="date"
                aria-label="Report start date"
                value={reportDateFrom}
                onChange={(e) => setReportDateFrom(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
              <input
                type="date"
                aria-label="Report end date"
                value={reportDateTo}
                onChange={(e) => setReportDateTo(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Summary
            </button>
          </div>

          {/* P&L Summary */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                Profit &amp; Loss Statement — {reportData.label}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {settings?.businessName || 'Noh Laundry'} · Currency: {currency} · Scope:{' '}
                {selectedBranchId === 'all'
                  ? 'All Branches'
                  : branches.find((b) => b.branchId === selectedBranchId)?.name || selectedBranchId}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500">Gross Collections</p>
                <p className="font-mono text-lg font-bold mt-1">
                  {formatMoney(reportData.grossCollections, currency)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500">Refunds</p>
                <p className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400 mt-1">
                  - {formatMoney(reportData.refunds, currency)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500">Net Revenue</p>
                <p className="font-mono text-lg font-bold text-blue-600 dark:text-blue-400 mt-1">
                  {formatMoney(reportData.netRevenue, currency)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-xs text-slate-500">Expenses</p>
                <p className="font-mono text-lg font-bold mt-1">
                  {formatMoney(reportData.totalExpenses, currency)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900">
                <p className="text-xs text-blue-700 dark:text-blue-300 font-semibold">
                  Net Profit / Loss
                </p>
                <p
                  className={`font-mono text-lg font-bold mt-1 ${
                    reportData.netProfit >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatMoney(reportData.netProfit, currency)}
                </p>
              </div>
            </div>
          </div>

          {/* All 8 Downloadable Reports Grid (PDF + Excel) */}
          <div className="no-print grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                title: '1. Customers Report',
                desc: `${filteredCustomers.length} customer accounts & lifetime spend`,
                onPdf: () =>
                  exportCustomersReport({
                    format: 'pdf',
                    customers: filteredCustomers,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
                onExcel: () =>
                  exportCustomersReport({
                    format: 'excel',
                    customers: filteredCustomers,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
              },
              {
                title: '2. Laundry Orders Report',
                desc: `${reportData.periodOrders.length} orders in selected period`,
                onPdf: () =>
                  exportOrdersToPDF(
                    reportData.periodOrders,
                    settings,
                    `Orders Report (${reportData.label})`,
                    branches
                  ),
                onExcel: () =>
                  exportOrdersToExcel(
                    reportData.periodOrders,
                    `noh-laundry-orders-${reportPeriod}.xlsx`,
                    branches
                  ),
              },
              {
                title: '3. Branch Performance',
                desc: `${branches.length} branches revenue & order comparison`,
                onPdf: () =>
                  exportBranchPerformanceReport({
                    format: 'pdf',
                    branches,
                    customers: filteredCustomers,
                    staffList: filteredStaffList,
                    orders: reportData.periodOrders,
                    payments: reportData.periodPayments,
                    settings,
                    periodLabel: reportData.label,
                  }),
                onExcel: () =>
                  exportBranchPerformanceReport({
                    format: 'excel',
                    branches,
                    customers: filteredCustomers,
                    staffList: filteredStaffList,
                    orders: reportData.periodOrders,
                    payments: reportData.periodPayments,
                    settings,
                    periodLabel: reportData.label,
                  }),
              },
              {
                title: '4. Revenue & P&L Report',
                desc: 'Collections, refunds, expenses & net profit',
                onPdf: () =>
                  exportFinancialReportToPDF({
                    periodLabel: reportData.label,
                    payments: reportData.periodPayments,
                    expenses: reportData.periodExpenses,
                    settings,
                  }),
                onExcel: () =>
                  exportFinancialReportToExcel({
                    periodLabel: reportData.label,
                    payments: reportData.periodPayments,
                    expenses: reportData.periodExpenses,
                    currencyCode: currency,
                  }),
              },
              {
                title: '5. Payments Ledger Report',
                desc: `${reportData.periodPayments.length} verified payment entries`,
                onPdf: () =>
                  exportPaymentsOnlyReport({
                    format: 'pdf',
                    payments: reportData.periodPayments,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
                onExcel: () =>
                  exportPaymentsOnlyReport({
                    format: 'excel',
                    payments: reportData.periodPayments,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
              },
              {
                title: '6. Outstanding Payments',
                desc: 'Unpaid & partially paid balances due',
                onPdf: () =>
                  exportOutstandingPaymentsReport({
                    format: 'pdf',
                    orders: reportData.periodOrders,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
                onExcel: () =>
                  exportOutstandingPaymentsReport({
                    format: 'excel',
                    orders: reportData.periodOrders,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
              },
              {
                title: '7. Employee Performance',
                desc: `${filteredStaffList.length} employees order throughput`,
                onPdf: () =>
                  exportEmployeePerformanceReport({
                    format: 'pdf',
                    staffList: filteredStaffList,
                    orders: reportData.periodOrders,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
                onExcel: () =>
                  exportEmployeePerformanceReport({
                    format: 'excel',
                    staffList: filteredStaffList,
                    orders: reportData.periodOrders,
                    branches,
                    settings,
                    periodLabel: reportData.label,
                  }),
              },
              {
                title: '8. Clothing Category Sales',
                desc: 'Garment pieces & revenue per category',
                onPdf: () =>
                  exportClothingCategorySalesReport({
                    format: 'pdf',
                    orders: reportData.periodOrders,
                    settings,
                    periodLabel: reportData.label,
                  }),
                onExcel: () =>
                  exportClothingCategorySalesReport({
                    format: 'excel',
                    orders: reportData.periodOrders,
                    settings,
                    periodLabel: reportData.label,
                  }),
              },
            ].map((rep) => (
              <div
                key={rep.title}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {rep.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{rep.desc}</p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={rep.onExcel}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Excel
                  </button>
                  <button
                    type="button"
                    onClick={rep.onPdf}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Receipt Inspection & Approval Modal */}
      {reviewReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-2xl my-6 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">
                  Verify Payment Receipt — #{reviewReceipt.trackingNumber}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {reviewReceipt.customerName} · {reviewReceipt.method} · Ref:{' '}
                  {reviewReceipt.paymentReference}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewReceipt(null)}
                className="p-1.5 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-slate-500">Submitted Amount</p>
                  <p className="font-mono font-bold text-sm text-blue-600 dark:text-blue-400 mt-0.5">
                    {formatMoney(reviewReceipt.amount, reviewReceipt.currencyCode)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Method</p>
                  <p className="font-semibold mt-0.5">{reviewReceipt.method}</p>
                </div>
                <div>
                  <p className="text-slate-500">Reference #</p>
                  <p className="font-mono font-semibold mt-0.5">{reviewReceipt.paymentReference}</p>
                </div>
                <div>
                  <p className="text-slate-500">Status</p>
                  <span
                    className={`inline-flex px-2 py-0.5 mt-0.5 rounded border text-[11px] font-semibold ${getPaymentBadgeClasses(reviewReceipt.status)}`}
                  >
                    {reviewReceipt.status}
                  </span>
                </div>
              </div>

              {/* Uploaded Receipt Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">Uploaded Receipt File ({reviewReceipt.receiptFileName})</p>
                  <a
                    href={reviewReceipt.receiptFileUrl}
                    download={reviewReceipt.receiptFileName}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Download / Open
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-slate-100 dark:bg-slate-950 overflow-hidden flex items-center justify-center min-h-[220px] max-h-[380px]">
                  {reviewReceipt.receiptFileType === 'image' ? (
                    <img
                      src={reviewReceipt.receiptFileUrl}
                      alt={reviewReceipt.receiptFileName}
                      className="max-h-[360px] w-auto object-contain"
                    />
                  ) : (
                    <div className="p-8 text-center space-y-2">
                      <FileText className="w-10 h-10 text-blue-600 mx-auto" />
                      <p className="text-sm font-semibold">{reviewReceipt.receiptFileName}</p>
                      <a
                        href={reviewReceipt.receiptFileUrl}
                        download={reviewReceipt.receiptFileName}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download PDF Receipt
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {reviewReceipt.notes && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  <strong>Customer Note:</strong> {reviewReceipt.notes}
                </p>
              )}

              {/* Approval / Rejection Controls */}
              {(reviewReceipt.status === 'Payment Submitted' ||
                reviewReceipt.status === 'Under Verification' ||
                isSuperAdmin) && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Rejection Reason (required only if rejecting)
                    </label>
                    <input
                      type="text"
                      maxLength={500}
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="e.g., Blurry image, wrong reference number, or transfer not received..."
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {reviewReceipt.status === 'Payment Submitted' && (
                      <button
                        type="button"
                        disabled={reviewBusy}
                        onClick={() => void markUnderVerification(reviewReceipt)}
                        className="px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-lg cursor-pointer"
                      >
                        Mark Under Verification
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={reviewBusy}
                      onClick={() => void rejectReceipt(reviewReceipt)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject Receipt
                    </button>
                    {reviewReceipt.status !== 'Approved' && (
                      <button
                        type="button"
                        disabled={reviewBusy}
                        onClick={() => void approveReceipt(reviewReceipt)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve Payment
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Record Payment / Refund Modal */}
      {payOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">
                  {payType === 'payment' ? 'Record Customer Payment' : 'Record Refund'}
                </h3>
                <p className="text-xs font-mono text-slate-500">
                  #{payOrder.trackingNumber} · {payOrder.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayOrder(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="p-6 space-y-4">
              {payError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{payError}</span>
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs flex justify-between">
                <span>
                  Total: <strong className="font-mono">{formatMoney(payOrder.grandTotal, currency)}</strong>
                </span>
                <span>
                  Remaining:{' '}
                  <strong className="font-mono text-blue-600 dark:text-blue-400">
                    {formatMoney(payOrder.remainingBalance, currency)}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Amount ({currency}) *</label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Payment Method *</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Ref / Txn Code</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Telebirr / Bank ref"
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Notes</label>
                <input
                  type="text"
                  maxLength={500}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Optional payment or refund memo"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayOrder(null)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className={`px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer ${
                    payType === 'refund'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {submittingPay
                    ? 'Saving...'
                    : payType === 'payment'
                      ? 'Confirm Payment'
                      : 'Issue Refund'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Expense Modal */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Record Operating Expense</h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateExpense} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Category *</label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Date *</label>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold">Description *</label>
                <input
                  type="text"
                  required
                  maxLength={300}
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="E.g., 5x 20L Commercial Detergent drums"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Amount ({currency}) *</label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="0.01"
                    value={expAmount}
                    onChange={(e) => setExpAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Payment Method</label>
                  <select
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Vendor</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={expVendor}
                    onChange={(e) => setExpVendor(e.target.value)}
                    placeholder="Optional supplier"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold">Branch</label>
                  <select
                    disabled={isBranchAdmin && !isSuperAdmin}
                    value={expBranchId}
                    onChange={(e) => setExpBranchId(e.target.value)}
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

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExpenseModal(false)}
                  className="px-4 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingExp}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  {savingExp ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
