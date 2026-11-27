import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Users,
  Building2,
  UserCog,
  ShoppingBag,
  Clock,
  FileCheck2,
  Droplets,
  Wind,
  Sparkles,
  PackageCheck,
  CheckCircle2,
  Wallet,
  AlertCircle,
  Plus,
  CalendarClock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatDateTime,
  formatMoney,
  formatMoneyShort,
  round2,
  toIsoDate,
} from '../../lib/helpers';

interface AdminDashboardProps {
  onNewOrder: () => void;
  onNavigate: (tab: string) => void;
}

type RevenueRange = 'daily' | 'weekly' | 'monthly' | 'yearly';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onNewOrder, onNavigate }) => {
  const {
    branches,
    filteredOrders,
    filteredCustomers,
    filteredPayments,
    filteredPaymentReceipts,
    filteredStaffList,
    activityLogs,
    settings,
    theme,
  } = useApp();

  const [revenueRange, setRevenueRange] = useState<RevenueRange>('monthly');
  const currency = settings?.currencyCode || 'ETB';
  const todayStr = toIsoDate(new Date());

  // All 13 executive & operational KPIs
  const stats = useMemo(() => {
    const activeOrders = filteredOrders.filter((o) => o.status !== 'Cancelled');
    const ordersToday = filteredOrders.filter((o) => o.registrationDate.startsWith(todayStr)).length;
    const awaitingPayment = activeOrders.filter(
      (o) =>
        o.status === 'Payment Pending' ||
        o.paymentStatus === 'Unpaid' ||
        o.paymentStatus === 'Rejected'
    ).length;
    const paymentsAwaitingApproval = filteredPaymentReceipts.filter(
      (r) => r.status === 'Payment Submitted' || r.status === 'Under Verification'
    ).length;
    const washing = activeOrders.filter((o) => o.status === 'Washing').length;
    const drying = activeOrders.filter((o) => o.status === 'Drying').length;
    const finished = activeOrders.filter((o) => o.status === 'Finished').length;
    const readyForPickup = activeOrders.filter((o) => o.status === 'Ready for Pickup').length;
    const collected = activeOrders.filter((o) => o.status === 'Collected').length;

    const totalRevenue = round2(
      filteredPayments.reduce(
        (sum, p) => (p.type === 'payment' ? sum + p.amount : sum - p.amount),
        0
      )
    );
    const pendingPayments = round2(
      activeOrders.reduce((sum, o) => sum + (o.remainingBalance || 0), 0)
    );

    return {
      totalCustomers: filteredCustomers.length,
      totalBranches: branches.filter((b) => b.isActive).length,
      allBranchesCount: branches.length,
      totalEmployees: filteredStaffList.filter((s) => s.status === 'active').length,
      totalOrders: filteredOrders.length,
      ordersToday,
      awaitingPayment,
      paymentsAwaitingApproval,
      washing,
      drying,
      finished,
      readyForPickup,
      collected,
      totalRevenue,
      pendingPayments,
    };
  }, [
    branches,
    filteredOrders,
    filteredCustomers,
    filteredPayments,
    filteredPaymentReceipts,
    filteredStaffList,
    todayStr,
  ]);

  // Dynamic Revenue Trends (Daily / Weekly / Monthly / Yearly)
  const revenueTrendData = useMemo(() => {
    const now = new Date();
    if (revenueRange === 'daily') {
      const days: { key: string; label: string; revenue: number }[] = [];
      for (let i = 13; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = toIsoDate(d);
        days.push({
          key,
          label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          revenue: 0,
        });
      }
      for (const p of filteredPayments) {
        const b = days.find((d) => d.key === p.paymentDate);
        if (b) b.revenue = round2(b.revenue + (p.type === 'payment' ? p.amount : -p.amount));
      }
      return days;
    }

    if (revenueRange === 'weekly') {
      const weeks: { start: string; end: string; label: string; revenue: number }[] = [];
      for (let i = 7; i >= 0; i--) {
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i * 7);
        const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
        weeks.push({
          start: toIsoDate(start),
          end: toIsoDate(end),
          label: `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
          revenue: 0,
        });
      }
      for (const p of filteredPayments) {
        const b = weeks.find((w) => p.paymentDate >= w.start && p.paymentDate <= w.end);
        if (b) b.revenue = round2(b.revenue + (p.type === 'payment' ? p.amount : -p.amount));
      }
      return weeks.map(({ start, label, revenue }) => ({ key: start, label, revenue }));
    }

    if (revenueRange === 'yearly') {
      const years: { key: string; label: string; revenue: number }[] = [];
      for (let i = 3; i >= 0; i--) {
        const y = String(now.getFullYear() - i);
        years.push({ key: y, label: y, revenue: 0 });
      }
      for (const p of filteredPayments) {
        const b = years.find((y) => y.key === p.paymentDate.slice(0, 4));
        if (b) b.revenue = round2(b.revenue + (p.type === 'payment' ? p.amount : -p.amount));
      }
      return years;
    }

    // Monthly (last 6 months)
    const months: { key: string; label: string; revenue: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({
        key,
        label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        revenue: 0,
      });
    }
    for (const p of filteredPayments) {
      const b = months.find((m) => m.key === p.paymentDate.slice(0, 7));
      if (b) b.revenue = round2(b.revenue + (p.type === 'payment' ? p.amount : -p.amount));
    }
    return months;
  }, [filteredPayments, revenueRange]);

  // Orders per Branch
  const ordersPerBranchData = useMemo(() => {
    return branches.map((b) => {
      const bOrders = filteredOrders.filter((o) => o.branchId === b.branchId);
      const bRevenue = filteredPayments
        .filter((p) => p.branchId === b.branchId && p.type === 'payment')
        .reduce((s, p) => s + p.amount, 0);
      return {
        name: b.code || b.name.slice(0, 14),
        fullName: b.name,
        orders: bOrders.length,
        revenue: round2(bRevenue),
      };
    });
  }, [branches, filteredOrders, filteredPayments]);

  // Customer Growth (last 6 months cumulative)
  const customerGrowthData = useMemo(() => {
    const now = new Date();
    const months: { key: string; label: string; newCustomers: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({
        key,
        label: d.toLocaleDateString('en-US', { month: 'short' }),
        newCustomers: 0,
      });
    }
    for (const c of filteredCustomers) {
      const iso = c.createdAt?.toDate ? c.createdAt.toDate().toISOString() : '';
      const key = iso.slice(0, 7);
      const bucket = months.find((m) => m.key === key);
      if (bucket) bucket.newCustomers += 1;
    }
    let running = 0;
    return months.map((m) => {
      running += m.newCustomers;
      return { ...m, total: running };
    });
  }, [filteredCustomers]);

  // Popular clothing categories
  const popularClothing = useMemo(() => {
    const counts = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const order of filteredOrders) {
      if (order.status === 'Cancelled') continue;
      for (const item of order.items) {
        const prev = counts.get(item.clothingTypeName) || {
          name: item.clothingTypeName,
          quantity: 0,
          revenue: 0,
        };
        prev.quantity += item.quantity;
        prev.revenue += item.lineTotal;
        counts.set(item.clothingTypeName, prev);
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 6);
  }, [filteredOrders]);

  const axisStroke = theme === 'dark' ? '#94a3b8' : '#64748b';
  const gridStroke = theme === 'dark' ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0f172a' : '#ffffff',
    borderColor: theme === 'dark' ? '#334155' : '#e2e8f0',
    borderRadius: '8px',
    fontSize: '12px',
    color: theme === 'dark' ? '#f8fafc' : '#0f172a',
  };

  const primaryKpis = [
    {
      label: 'Total Revenue',
      value: formatMoneyShort(stats.totalRevenue, currency),
      sub: 'Verified company collections',
      icon: Wallet,
      accent: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Pending Payments',
      value: formatMoneyShort(stats.pendingPayments, currency),
      sub: `${stats.awaitingPayment} orders awaiting payment`,
      icon: AlertCircle,
      accent: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Receipts Awaiting Approval',
      value: String(stats.paymentsAwaitingApproval),
      sub: 'Customer uploads pending review',
      icon: FileCheck2,
      accent: 'text-indigo-600 dark:text-indigo-400',
      onClick: () => onNavigate('accounting'),
    },
    {
      label: 'Total Laundry Orders',
      value: String(stats.totalOrders),
      sub: `${stats.ordersToday} received today`,
      icon: ShoppingBag,
      accent: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: 'Total Branches',
      value: String(stats.totalBranches),
      sub: `${stats.allBranchesCount} configured locations`,
      icon: Building2,
      accent: 'text-sky-600 dark:text-sky-400',
      onClick: () => onNavigate('branches'),
    },
    {
      label: 'Total Customers',
      value: String(stats.totalCustomers),
      sub: 'Registered across branches',
      icon: Users,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Active Employees',
      value: String(stats.totalEmployees),
      sub: 'Branch admins & staff',
      icon: UserCog,
      accent: 'text-slate-600 dark:text-slate-400',
    },
    {
      label: 'Orders Awaiting Payment',
      value: String(stats.awaitingPayment),
      sub: 'Unpaid or pending verification',
      icon: Clock,
      accent: 'text-rose-600 dark:text-rose-400',
    },
  ];

  const pipelineCards = [
    { label: 'Washing', value: stats.washing, icon: Droplets, color: 'text-blue-600 dark:text-blue-400' },
    { label: 'Drying', value: stats.drying, icon: Wind, color: 'text-indigo-600 dark:text-indigo-400' },
    { label: 'Finished', value: stats.finished, icon: Sparkles, color: 'text-cyan-600 dark:text-cyan-400' },
    { label: 'Ready for Pickup', value: stats.readyForPickup, icon: PackageCheck, color: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Collected', value: stats.collected, icon: CheckCircle2, color: 'text-green-600 dark:text-green-400' },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            Noh Laundry — Super Admin Command Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Company-wide multi-branch analytics, receipt verification queue, and operational pipeline.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('branches')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Manage Branches
          </button>
          <button
            type="button"
            onClick={() => onNavigate('accounting')}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Verify Receipts ({stats.paymentsAwaitingApproval})
          </button>
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Laundry Order
          </button>
        </div>
      </div>

      {/* Primary 8 KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {primaryKpis.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              onClick={card.onClick}
              className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-start justify-between gap-3 ${
                card.onClick ? 'cursor-pointer hover:border-blue-400 dark:hover:border-blue-600 transition-colors' : ''
              }`}
            >
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
                <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100 truncate">
                  {card.value}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{card.sub}</p>
              </div>
              <div className={`p-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 ${card.accent}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* 5-Stage Laundry Processing Pipeline Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {pipelineCards.map((stage) => {
          const Icon = stage.icon;
          return (
            <div
              key={stage.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3.5 flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {stage.label}
                </p>
                <p className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {stage.value}
                </p>
              </div>
              <Icon className={`w-4 h-4 shrink-0 ${stage.color}`} />
            </div>
          );
        })}
      </div>

      {/* Charts Row 1: Revenue Trends (Daily/Weekly/Monthly/Yearly) + Popular Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                Revenue Collections ({currency})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verified net revenue across selected branches
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['daily', 'weekly', 'monthly', 'yearly'] as RevenueRange[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRevenueRange(r)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md capitalize cursor-pointer ${
                    revenueRange === r
                      ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueTrendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisStroke, fontSize: 11 }}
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
                  formatter={(value) => [formatMoney(Number(value ?? 0), currency), 'Net Revenue']}
                />
                <Bar dataKey="revenue" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Popular Clothing Categories */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Popular Clothing Categories
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ranked by total garment pieces processed
            </p>
          </div>

          {popularClothing.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No garment volume recorded yet.
              </p>
              <button
                type="button"
                onClick={onNewOrder}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Register your first order
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {popularClothing.map((item) => {
                const maxQty = popularClothing[0]?.quantity || 1;
                const pct = Math.max(8, Math.round((item.quantity / maxQty) * 100));
                return (
                  <div key={item.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {item.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {item.quantity} pcs · {formatMoneyShort(item.revenue, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 dark:bg-blue-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2: Orders per Branch + Customer Growth */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
                Orders per Branch
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Order volume comparison across Noh Laundry branches
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('branches')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Branch Details
            </button>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ordersPerBranchData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: axisStroke, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisStroke, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => [`${Number(value ?? 0)} orders`, 'Orders']}
                />
                <Bar dataKey="orders" fill="#0ea5e9" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Customer Growth (6 Months)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cumulative new customer registrations over time
            </p>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={customerGrowthData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisStroke, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: axisStroke, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={40}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value, name) => [
                    String(Number(value ?? 0)),
                    name === 'total' ? 'Cumulative Customers' : 'New This Month',
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="total"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#10b981' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Activity Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-slate-100">
              Recent System Activities
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auditable log of orders, receipt reviews, branch edits, and status updates
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('operations')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            View All Logs
          </button>
        </div>

        {activityLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Activity events will appear here automatically as your team operates.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activityLogs.slice(0, 6).map((log) => (
              <div
                key={log.logId}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {log.action}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      · {log.actorName} ({log.actorRole})
                    </span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">{log.details}</p>
                </div>
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-mono shrink-0">
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>
                    {log.createdAt?.toDate
                      ? formatDateTime(log.createdAt.toDate().toISOString())
                      : 'Just now'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
