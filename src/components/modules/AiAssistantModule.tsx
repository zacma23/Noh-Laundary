import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Sparkles,
  ShieldCheck,
  Building2,
  Trash2,
  Receipt,
  ExternalLink,
  User,
  AlertCircle,
  Loader2,
  Calendar,
  Database,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import {
  formatDateOnly,
  formatMoney,
  getPaymentBadgeClasses,
  getStatusColorClasses,
} from '../../lib/helpers';
import { getTodayDualSummary } from '../../lib/ethiopianCalendar';
import { AiChatMessage, AiStructuredResults, Customer, LaundryOrder } from '../../types';

interface AiAssistantModuleProps {
  onOpenCustomer: (customer: Customer) => void;
  onOpenOrder: (order: LaundryOrder) => void;
  onOpenReceipt: (order: LaundryOrder) => void;
}

const PROMPT_SUGGESTIONS: { category: string; prompt: string }[] = [
  { category: 'Orders Today', prompt: 'How many laundry orders do we have today and what are their statuses?' },
  { category: 'Unpaid', prompt: 'Show all orders with unpaid balances and total amount due.' },
  { category: 'Revenue', prompt: 'Compare revenue and order volume between branches this month.' },
  { category: 'Receipts', prompt: 'How many customer payment receipts are awaiting approval?' },
  { category: 'Delayed', prompt: 'Which active orders are delayed or ready for pickup?' },
  { category: 'Ethiopian Cal', prompt: 'Show all orders from Hidar 2019 in the Ethiopian calendar.' },
  { category: 'Employees', prompt: 'Which employees currently have unfinished assigned orders?' },
  { category: 'Customers', prompt: 'How many customers are registered in each branch?' },
];

/**
 * Safely renders simple markdown-style bold (**text**) and bullet lines as React nodes
 * without ever using dangerouslySetInnerHTML.
 */
function renderSafeFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  const renderInline = (line: string, lineIdx: number) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={`${lineIdx}-${idx}`} className="font-semibold text-slate-900 dark:text-slate-100">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={`${lineIdx}-${idx}`}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;
        const bulletMatch = /^[-*•]\s+(.*)$/.exec(line.trim());
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-blue-600 dark:text-blue-400 mt-0.5 shrink-0">•</span>
              <span>{renderInline(bulletMatch[1], idx)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInline(line, idx)}</p>;
      })}
    </div>
  );
}

export const AiAssistantModule: React.FC<AiAssistantModuleProps> = ({
  onOpenCustomer,
  onOpenOrder,
  onOpenReceipt,
}) => {
  const {
    firebaseUser,
    userAccount,
    isBranchAdmin,
    isSuperAdmin,
    branches,
    orders,
    customers,
    aiSettings,
    settings,
    calendarSystem,
    toggleCalendarSystem,
  } = useApp();

  const currency = settings?.currencyCode || 'ETB';
  const todayDual = useMemo(() => getTodayDualSummary(), []);
  const assistantTitle = aiSettings?.assistantName?.trim() || 'Noh Laundry AI Assistant';
  const isDisabled = aiSettings?.enabled === false;

  const assignedBranchName = useMemo(() => {
    if (!isBranchAdmin || isSuperAdmin) return 'All Branches';
    return branches.find((b) => b.branchId === userAccount?.branchId)?.name || 'Assigned Branch';
  }, [isBranchAdmin, isSuperAdmin, branches, userAccount?.branchId]);

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [serverStatus, setServerStatus] = useState<{
    checked: boolean;
    configured: boolean;
    model: string;
    error?: string;
  }>({ checked: false, configured: true, model: 'gemini-4-hydrogen' });

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      if (!firebaseUser) return;
      try {
        const token = await firebaseUser.getIdToken();
        const res = await fetch('/api/ai/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setServerStatus({
            checked: true,
            configured: false,
            model: 'gemini-4-hydrogen',
            error: data.error || 'AI service unavailable.',
          });
        } else {
          setServerStatus({
            checked: true,
            configured: Boolean(data.configured),
            model: data.defaultModel || 'gemini-4-hydrogen',
          });
        }
      } catch {
        if (!active) return;
        setServerStatus({
          checked: true,
          configured: false,
          model: 'gemini-4-hydrogen',
          error: 'Could not reach the backend AI endpoint.',
        });
      }
    };
    void checkStatus();
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Compute last result IDs for natural conversational follow-up filtering
  const lastResultContext = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const r = messages[i].results;
      if (r && ((r.orders && r.orders.length > 0) || (r.customers && r.customers.length > 0))) {
        return {
          orderIds: (r.orders || []).map((o) => o.orderId).slice(0, 100),
          customerIds: (r.customers || []).map((c) => c.customerId).slice(0, 100),
        };
      }
    }
    return undefined;
  }, [messages]);

  const sendMessage = async (textToSend?: string) => {
    const clean = (textToSend ?? input).trim();
    if (!clean || sending || !firebaseUser || isDisabled) return;

    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = messages
      .filter((m) => !m.error)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);

    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          message: clean,
          history: nextHistory,
          calendarSystem,
          lastResultContext,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errMsg: AiChatMessage = {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: data.error || 'The AI assistant could not process your request.',
          timestamp: new Date().toISOString(),
          error: true,
        };
        setMessages((prev) => [...prev, errMsg]);
      } else {
        const assistantMsg: AiChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.answer || 'Operational query completed.',
          timestamp: new Date().toISOString(),
          toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
          results: data.results as AiStructuredResults | undefined,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content:
            'Network error while connecting to the Noh Laundry AI server. Please check your connection and try again.',
          timestamp: new Date().toISOString(),
          error: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const renderStructuredResults = (res: AiStructuredResults) => {
    const hasStats = Boolean(res.summaryStats && res.summaryStats.length > 0);
    const hasChart = Boolean(res.chart && res.chart.data && res.chart.data.length > 0);
    const hasOrders = Boolean(res.orders && res.orders.length > 0);
    const hasCustomers = Boolean(res.customers && res.customers.length > 0);
    const hasBranches = Boolean(res.branches && res.branches.length > 0);
    const hasEmployees = Boolean(res.employees && res.employees.length > 0);
    const hasReceipts = Boolean(res.receipts && res.receipts.length > 0);

    if (
      !hasStats &&
      !hasChart &&
      !hasOrders &&
      !hasCustomers &&
      !hasBranches &&
      !hasEmployees &&
      !hasReceipts
    ) {
      return null;
    }

    return (
      <div className="mt-4 space-y-4">
        {/* KPI Summary Strip */}
        {hasStats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {res.summaryStats!.map((st, idx) => (
              <div
                key={`${st.label}-${idx}`}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <p className="text-[11px] text-slate-500 truncate">{st.label}</p>
                <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                  {st.value}
                </p>
                {st.detail && (
                  <p className="text-[10px] text-slate-500 truncate mt-0.5">{st.detail}</p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Inline Recharts Bar Chart */}
        {hasChart && res.chart && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {res.chart.title}
            </p>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={res.chart.data} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(value) => [
                      Number(value ?? 0).toLocaleString(),
                      res.chart?.metricLabel || 'Value',
                    ]}
                  />
                  <Bar dataKey="value" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Orders Result Table */}
        {hasOrders && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Orders ({res.orders!.length})
            </div>
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 sticky top-0">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">Order #</th>
                    <th className="text-left font-semibold px-3 py-2">Customer</th>
                    <th className="text-left font-semibold px-3 py-2">Branch</th>
                    <th className="text-left font-semibold px-3 py-2">Date</th>
                    <th className="text-left font-semibold px-3 py-2">Status</th>
                    <th className="text-right font-semibold px-3 py-2">Total / Due</th>
                    <th className="text-right font-semibold px-3 py-2">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {res.orders!.map((o) => {
                    const liveOrder = orders.find((x) => x.orderId === o.orderId);
                    const liveCustomer = customers.find((c) => c.customerId === o.customerId);
                    return (
                      <tr key={o.orderId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2 font-mono font-semibold text-blue-700 dark:text-blue-400">
                          #{o.trackingNumber}
                        </td>
                        <td className="px-3 py-2">
                          {liveCustomer ? (
                            <button
                              type="button"
                              onClick={() => onOpenCustomer(liveCustomer)}
                              className="font-medium hover:underline text-left cursor-pointer"
                            >
                              {o.customerName}
                            </button>
                          ) : (
                            <span className="font-medium">{o.customerName}</span>
                          )}
                          <p className="font-mono text-[10px] text-slate-500">{o.customerPhone}</p>
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                          {o.branchName}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatDateOnly(o.registrationDate)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col gap-1 items-start">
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
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <div>{formatMoney(o.grandTotal, o.currencyCode)}</div>
                          {o.remainingBalance > 0 && (
                            <div className="text-[10px] text-rose-600 dark:text-rose-400">
                              Due {formatMoney(o.remainingBalance, o.currencyCode)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {liveOrder && (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onOpenReceipt(liveOrder)}
                                title="View Receipt"
                                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenOrder(liveOrder)}
                                title="Inspect Order"
                                className="p-1 rounded hover:bg-blue-50 dark:hover:bg-blue-950/60 text-blue-600 dark:text-blue-400 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

        {/* Customers Result Table */}
        {hasCustomers && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Customers ({res.customers!.length})
            </div>
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 sticky top-0">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">Customer</th>
                    <th className="text-left font-semibold px-3 py-2">Phone</th>
                    <th className="text-left font-semibold px-3 py-2">Branch</th>
                    <th className="text-right font-semibold px-3 py-2">Orders</th>
                    <th className="text-right font-semibold px-3 py-2">Balance</th>
                    <th className="text-right font-semibold px-3 py-2">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {res.customers!.map((c) => {
                    const liveCustomer = customers.find((x) => x.customerId === c.customerId);
                    return (
                      <tr key={c.customerId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-3 py-2">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {c.fullName}
                          </p>
                          <p className="font-mono text-[10px] text-slate-500">{c.customerId}</p>
                        </td>
                        <td className="px-3 py-2 font-mono">{c.phone}</td>
                        <td className="px-3 py-2">{c.branchName}</td>
                        <td className="px-3 py-2 text-right font-mono">
                          {c.totalOrders} ({c.activeOrdersCount} active)
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">
                          {formatMoney(c.outstandingBalance, currency)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {liveCustomer && (
                            <button
                              type="button"
                              onClick={() => onOpenCustomer(liveCustomer)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 rounded cursor-pointer"
                            >
                              <User className="w-3 h-3" />
                              View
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

        {/* Branch Metrics Table */}
        {hasBranches && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Branch Performance ({res.branches!.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">Branch</th>
                    <th className="text-right font-semibold px-3 py-2">Customers</th>
                    <th className="text-right font-semibold px-3 py-2">Orders</th>
                    <th className="text-right font-semibold px-3 py-2">Active</th>
                    <th className="text-right font-semibold px-3 py-2">Revenue</th>
                    <th className="text-right font-semibold px-3 py-2">Unpaid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {res.branches!.map((b) => (
                    <tr key={b.branchId}>
                      <td className="px-3 py-2 font-semibold">{b.branchName}</td>
                      <td className="px-3 py-2 text-right font-mono">{b.customersCount}</td>
                      <td className="px-3 py-2 text-right font-mono">{b.ordersCount}</td>
                      <td className="px-3 py-2 text-right font-mono">{b.pendingOrdersCount}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(b.revenue, currency)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-rose-600 dark:text-rose-400">
                        {formatMoney(b.outstandingBalance, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Employee Metrics Table */}
        {hasEmployees && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Employee Workload ({res.employees!.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">Employee</th>
                    <th className="text-left font-semibold px-3 py-2">Branch</th>
                    <th className="text-right font-semibold px-3 py-2">Assigned</th>
                    <th className="text-right font-semibold px-3 py-2">Unfinished</th>
                    <th className="text-right font-semibold px-3 py-2">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {res.employees!.map((e) => (
                    <tr key={e.staffId}>
                      <td className="px-3 py-2 font-semibold">{e.fullName}</td>
                      <td className="px-3 py-2">{e.branchName}</td>
                      <td className="px-3 py-2 text-right font-mono">{e.assignedOrders}</td>
                      <td className="px-3 py-2 text-right font-mono text-amber-700 dark:text-amber-400">
                        {e.unfinishedOrders}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">
                        {e.completedOrders}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Payment Receipts Pending Table */}
        {hasReceipts && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Pending Payment Receipts ({res.receipts!.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">Order #</th>
                    <th className="text-left font-semibold px-3 py-2">Customer</th>
                    <th className="text-left font-semibold px-3 py-2">Method / Ref</th>
                    <th className="text-right font-semibold px-3 py-2">Amount</th>
                    <th className="text-left font-semibold px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {res.receipts!.map((r) => (
                    <tr key={r.receiptId}>
                      <td className="px-3 py-2 font-mono font-semibold text-blue-700 dark:text-blue-400">
                        #{r.trackingNumber}
                      </td>
                      <td className="px-3 py-2">{r.customerName}</td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {r.method} · {r.paymentReference}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">
                        {formatMoney(r.amount, r.currencyCode)}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getPaymentBadgeClasses(
                            r.status
                          )}`}
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              {assistantTitle}
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              <ShieldCheck className="w-3 h-3" />
              Read-Only Safe
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Ask operational questions about customers, orders, payments, branches, and employees in
            Gregorian or Ethiopian calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
            <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            Scope: {assignedBranchName}
          </span>
          <button
            type="button"
            onClick={toggleCalendarSystem}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            {calendarSystem === 'ethiopian'
              ? `EC: ${todayDual.ethiopian}`
              : `GC: ${todayDual.gregorian}`}
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              New Chat
            </button>
          )}
        </div>
      </div>

      {/* Warning Banners if disabled or unconfigured */}
      {isDisabled && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            The AI Assistant is currently disabled by the Super Admin. Enable it under System
            Settings &gt; AI Assistant Configuration.
          </span>
        </div>
      )}

      {serverStatus.checked && !serverStatus.configured && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-2.5 text-xs text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            {serverStatus.error ||
              'GEMINI_API_KEY is not configured in the server environment. Configure it in AI Studio Settings > Secrets.'}
          </span>
        </div>
      )}

      {/* Main Conversation Container */}
      <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {messages.length === 0 ? (
            <div className="max-w-3xl mx-auto py-6 space-y-6">
              <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h2 className="font-display font-bold text-lg text-slate-900 dark:text-slate-100">
                  Live Operational Intelligence for Noh Laundry
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                  Every answer queries live Firestore records within your permission scope—never
                  fabricated numbers. Follow-up questions like &ldquo;Which ones are ready?&rdquo; or
                  &ldquo;Show unpaid ones&rdquo; automatically filter the previous results.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PROMPT_SUGGESTIONS.map((item) => (
                  <button
                    key={item.prompt}
                    type="button"
                    disabled={sending || isDisabled}
                    onClick={() => void sendMessage(item.prompt)}
                    className="text-left p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      {item.category}
                    </span>
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mt-1">
                      {item.prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`rounded-2xl px-4 py-3.5 ${
                    msg.role === 'user'
                      ? 'max-w-xl bg-blue-600 text-white text-xs font-medium'
                      : msg.error
                        ? 'w-full max-w-4xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs'
                        : 'w-full max-w-5xl bg-slate-50/70 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : msg.error ? (
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{msg.content}</span>
                    </div>
                  ) : (
                    <div>
                      {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                            <Database className="w-3 h-3" />
                            Verified via:
                          </span>
                          {msg.toolsUsed.map((tool) => (
                            <span
                              key={tool}
                              className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900"
                            >
                              {tool}
                            </span>
                          ))}
                        </div>
                      )}
                      {renderSafeFormattedText(msg.content)}
                      {msg.results && renderStructuredResults(msg.results)}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                <span>Querying live Noh Laundry records...</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            disabled={sending || isDisabled}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              lastResultContext && lastResultContext.orderIds.length > 0
                ? 'Ask a follow-up (e.g., "Which ones are ready for pickup?" or "Show unpaid ones")...'
                : 'Ask about customers, orders, payments, branches, employees, or Ethiopian dates...'
            }
            className="flex-1 px-3.5 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:border-blue-500 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={sending || isDisabled || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Ask AI
          </button>
        </form>
      </div>
    </div>
  );
};
