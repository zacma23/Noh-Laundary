import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  Wallet,
  Calendar,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  Receipt,
  ArrowUpRight,
  Download,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  exportFinancialReportToExcel,
  exportFinancialReportToPDF,
  formatMoney,
  formatMoneyShort,
  isOrderPaidStatus,
  round2,
  toIsoDate,
} from '../../lib/helpers';

interface AccountantDashboardProps {
  onNavigate: (tab: string) => void;
}

export const AccountantDashboard: React.FC<AccountantDashboardProps> = ({ onNavigate }) => {
  const {
    filteredOrders,
    filteredPayments,
    filteredExpenses,
    pendingReceiptsCount,
    settings,
    theme,
  } = useApp();
  const currency = settings?.currencyCode || 'ETB';

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth();
  const currentMonthPrefix = `${currentYear}-${String(currentMonthIndex + 1).padStart(2, '0')}`;
  const currentMonthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const todayStr = toIsoDate(now);

  const metrics = useMemo(() => {
    const netAmount = (list: typeof filteredPayments) =>
      list.reduce((sum, p) => (p.type === 'payment' ? sum + p.amount : sum - p.amount), 0);

    const totalRevenue = round2(netAmount(filteredPayments));
    const dailyCollections = round2(
      netAmount(filteredPayments.filter((p) => p.paymentDate === todayStr))
    );
    const monthlyCollections = round2(
      netAmount(filteredPayments.filter((p) => p.paymentDate.startsWith(currentMonthPrefix)))
    );

    const nonCancelledOrders = filteredOrders.filter((o) => o.status !== 'Cancelled');
    const outstandingBalances = round2(
      nonCancelledOrders.reduce((sum, o) => sum + (o.remainingBalance || 0), 0)
    );
    const paidOrders = nonCancelledOrders.filter((o) => isOrderPaidStatus(o.paymentStatus)).length;
    const unpaidOrders = nonCancelledOrders.filter(
      (o) => !isOrderPaidStatus(o.paymentStatus) && o.paymentStatus !== 'Refunded'
    ).length;

    const totalExpenses = round2(filteredExpenses.reduce((sum, e) => sum + e.amount, 0));
    const monthlyExpenses = round2(
      filteredExpenses
        .filter((e) => e.expenseDate.startsWith(currentMonthPrefix))
        .reduce((sum, e) => sum + e.amount, 0)
    );
    const netProfit = round2(totalRevenue - totalExpenses);

    return {
      totalRevenue,
      dailyCollections,
      monthlyCollections,
      outstandingBalances,
      paidOrders,
      unpaidOrders,
      totalExpenses,
      monthlyExpenses,
      netProfit,
    };
  }, [filteredOrders, filteredPayments, filteredExpenses, todayStr, currentMonthPrefix]);

  // Daily Revenue Trends for the Current Month (Recharts LineChart dataset)
  const dailyRevenueTrendData = useMemo(() => {
    const daysInMonth = new Date(currentYear, currentMonthIndex + 1, 0).getDate();
    const dailyMap = new Map<string, { revenue: number; refunds: number; transactions: number }>();

    for (const p of filteredPayments) {
      if (!p.paymentDate.startsWith(currentMonthPrefix)) continue;
      const entry = dailyMap.get(p.paymentDate) || { revenue: 0, refunds: 0, transactions: 0 };
      if (p.type === 'payment') {
        entry.revenue = round2(entry.revenue + p.amount);
      } else {
        entry.refunds = round2(entry.refunds + p.amount);
      }
      entry.transactions += 1;
      dailyMap.set(p.paymentDate, entry);
    }

    const shortMonth = now.toLocaleDateString('en-US', { month: 'short' });
    const points: {
      day: string;
      date: string;
      netRevenue: number;
      grossCollections: number;
      transactions: number;
    }[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${currentMonthPrefix}-${String(d).padStart(2, '0')}`;
      const stats = dailyMap.get(dateStr) || { revenue: 0, refunds: 0, transactions: 0 };
      points.push({
        day: `${shortMonth} ${d}`,
        date: dateStr,
        netRevenue: round2(Math.max(0, stats.revenue - stats.refunds)),
        grossCollections: stats.revenue,
        transactions: stats.transactions,
      });
    }
    return points;
  }, [filteredPayments, currentYear, currentMonthIndex, currentMonthPrefix]);

  const peakDay = useMemo(() => {
    return dailyRevenueTrendData.reduce(
      (best, cur) => (cur.netRevenue > best.netRevenue ? cur : best),
      { day: '—', date: '', netRevenue: 0, grossCollections: 0, transactions: 0 }
    );
  }, [dailyRevenueTrendData]);

  // Payment methods breakdown
  const paymentMethodData = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of filteredPayments) {
      if (p.type !== 'payment') continue;
      map.set(p.method, round2((map.get(p.method) || 0) + p.amount));
    }
    return Array.from(map.entries())
      .map(([method, amount]) => ({ method, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [filteredPayments]);

  // Monthly Revenue vs Expenses (last 6 months)
  const revenueVsExpenseData = useMemo(() => {
    const months: { key: string; label: string; revenue: number; expenses: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonthIndex - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({
        key,
        label: d.toLocaleDateString('en-US', { month: 'short' }),
        revenue: 0,
        expenses: 0,
      });
    }
    for (const p of filteredPayments) {
      const bucket = months.find((m) => m.key === p.paymentDate.slice(0, 7));
      if (bucket) {
        bucket.revenue = round2(bucket.revenue + (p.type === 'payment' ? p.amount : -p.amount));
      }
    }
    for (const e of filteredExpenses) {
      const bucket = months.find((m) => m.key === e.expenseDate.slice(0, 7));
      if (bucket) {
        bucket.expenses = round2(bucket.expenses + e.amount);
      }
    }
    return months;
  }, [filteredPayments, filteredExpenses, currentYear, currentMonthIndex]);

  const axisStroke = theme === 'dark' ? '#94a3b8' : '#64748b';
  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '8px',
    fontSize: '12px',
    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
  };

  const monthPayments = useMemo(
    () => filteredPayments.filter((p) => p.paymentDate.startsWith(currentMonthPrefix)),
    [filteredPayments, currentMonthPrefix]
  );
  const monthExpenses = useMemo(
    () => filteredExpenses.filter((e) => e.expenseDate.startsWith(currentMonthPrefix)),
    [filteredExpenses, currentMonthPrefix]
  );

  const kpis = [
    {
      label: 'Total Revenue',
      value: formatMoneyShort(metrics.totalRevenue, currency),
      sub: 'All-time net collections',
      icon: Wallet,
      color: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Daily Collections',
      value: formatMoneyShort(metrics.dailyCollections, currency),
      sub: `Today (${todayStr})`,
      icon: Calendar,
      color: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Monthly Collections',
      value: formatMoneyShort(metrics.monthlyCollections, currency),
      sub: currentMonthLabel,
      icon: TrendingUp,
      color: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Outstanding Balances',
      value: formatMoneyShort(metrics.outstandingBalances, currency),
      sub: `${metrics.unpaidOrders} unpaid / partial orders`,
      icon: AlertCircle,
      color: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Approved / Paid Orders',
      value: String(metrics.paidOrders),
      sub: 'Fully settled',
      icon: CheckCircle2,
      color: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Receipts Awaiting Review',
      value: String(pendingReceiptsCount),
      sub: 'Uploaded customer receipts',
      icon: Clock,
      color: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      label: 'Expense Summary',
      value: formatMoneyShort(metrics.totalExpenses, currency),
      sub: `${formatMoneyShort(metrics.monthlyExpenses, currency)} this month`,
      icon: Receipt,
      color: 'text-slate-600 dark:text-slate-400',
    },
    {
      label: 'Net Profit',
      value: formatMoneyShort(metrics.netProfit, currency),
      sub: 'Revenue minus expenses',
      icon: ArrowUpRight,
      color: metrics.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Noh Laundry — Accountant Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Daily revenue trends, customer receipt verification, receivables tracking, and P&amp;L exports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportFinancialReportToExcel({
                periodLabel: currentMonthLabel,
                payments: monthPayments,
                expenses: monthExpenses,
                currencyCode: currency,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel ({currentMonthLabel.split(' ')[0]})
          </button>
          <button
            type="button"
            onClick={() =>
              exportFinancialReportToPDF({
                periodLabel: currentMonthLabel,
                payments: monthPayments,
                expenses: monthExpenses,
                settings,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PDF Report
          </button>
          <button
            type="button"
            onClick={() => onNavigate('accounting')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
          >
            Verify &amp; Record Payments
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-start justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{k.label}</p>
                <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                  {k.value}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{k.sub}</p>
              </div>
              <div className={`p-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 ${k.color}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* PRIMARY FOCAL CHART: Daily Revenue Trends for the Current Month (Recharts LineChart) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Daily Revenue Trends — {currentMonthLabel}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Day-by-day net payment collections recorded across the current month ({currency})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Month Total:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {formatMoney(metrics.monthlyCollections, currency)}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Peak Day:{' '}
              <strong className="font-mono text-blue-600 dark:text-blue-400">
                {peakDay.netRevenue > 0
                  ? `${peakDay.day} (${formatMoneyShort(peakDay.netRevenue, currency)})`
                  : 'No collections yet'}
              </strong>
            </span>
          </div>
        </div>

        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={dailyRevenueTrendData}
              margin={{ top: 10, right: 20, left: 4, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="day"
                tick={{ fill: axisStroke, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={22}
              />
              <YAxis
                tick={{ fill: axisStroke, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={68}
                tickFormatter={(v: number) => `${v.toLocaleString()}`}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value, name) => [
                  formatMoney(Number(value ?? 0), currency),
                  name === 'netRevenue' ? 'Net Daily Revenue' : 'Gross Collections',
                ]}
                labelFormatter={(label, payload) => {
                  const tx = payload?.[0]?.payload?.transactions ?? 0;
                  return `${label} (${tx} ${tx === 1 ? 'transaction' : 'transactions'})`;
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                formatter={(value) =>
                  value === 'netRevenue' ? `Net Daily Revenue (${currency})` : value
                }
              />
              <Line
                type="monotone"
                dataKey="netRevenue"
                name="netRevenue"
                stroke="#2563eb"
                strokeWidth={2.5}
                dot={{ r: 3, fill: '#2563eb', strokeWidth: 0 }}
                activeDot={{ r: 5.5, fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 2 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Secondary Financial Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Revenue vs. Operating Expenses
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              6-month cash flow comparison ({currency})
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={revenueVsExpenseData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisStroke, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: axisStroke, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={62}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value, name) => [
                    formatMoney(Number(value ?? 0), currency),
                    name === 'revenue' ? 'Revenue' : 'Expenses',
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="revenue" name="Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expenses" name="Expenses" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Collections by Payment Method
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Breakdown across Telebirr, Bank Transfer, Cash &amp; Card
            </p>
          </div>
          {paymentMethodData.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No payment records logged yet.
            </div>
          ) : (
            <div className="space-y-4">
              {paymentMethodData.map((row) => {
                const total = paymentMethodData.reduce((s, r) => s + r.amount, 0) || 1;
                const pct = Math.round((row.amount / total) * 100);
                return (
                  <div key={row.method} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {row.method}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatMoneyShort(row.amount, currency)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                        style={{ width: `${Math.max(5, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
