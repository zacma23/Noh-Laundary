import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  ShoppingBag,
  Users,
  Tag,
  Wallet,
  UserCog,
  Boxes,
  Settings,
  Bell,
  UserCircle,
  Sparkles,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  Building2,
  CheckCircle2,
  AlertCircle,
  Info,
  Bot,
  Search,
  Calendar,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { AuthScreen } from './components/AuthScreen';
import { OrderFormModal } from './components/OrderFormModal';
import { ReceiptModal } from './components/ReceiptModal';
import { PaymentReceiptUploadModal } from './components/PaymentReceiptUploadModal';
import { GlobalSearchBar } from './components/GlobalSearchBar';
import { CustomerQuickViewModal } from './components/CustomerQuickViewModal';
import { AdminDashboard } from './components/dashboards/AdminDashboard';
import { BranchAdminDashboard } from './components/dashboards/BranchAdminDashboard';
import { StaffDashboard } from './components/dashboards/StaffDashboard';
import { AccountantDashboard } from './components/dashboards/AccountantDashboard';
import { CustomerDashboard } from './components/dashboards/CustomerDashboard';
import { BranchesModule } from './components/modules/BranchesModule';
import { OrdersModule } from './components/modules/OrdersModule';
import { CustomersModule } from './components/modules/CustomersModule';
import { PricingCatalogModule } from './components/modules/PricingCatalogModule';
import { PaymentsAccountingModule } from './components/modules/PaymentsAccountingModule';
import { StaffModule } from './components/modules/StaffModule';
import { OperationsExtrasModule } from './components/modules/OperationsExtrasModule';
import { BusinessSettingsModule } from './components/modules/BusinessSettingsModule';
import { CustomerProfileModule } from './components/modules/CustomerProfileModule';
import { GlobalSearchModule } from './components/modules/GlobalSearchModule';
import { AiAssistantModule } from './components/modules/AiAssistantModule';
import { getTodayDualSummary } from './lib/ethiopianCalendar';
import { Customer, LaundryOrder, PortalView } from './types';

interface NavItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const WorkspaceShell: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    authReady,
    isSuperAdmin,
    isBranchAdmin,
    isAdmin,
    isEmployee,
    isAccountant,
    activePortal,
    setActivePortal,
    selectedBranchId,
    setSelectedBranchId,
    branches,
    settings,
    notifications,
    pendingReceiptsCount,
    theme,
    toggleTheme,
    calendarSystem,
    toggleCalendarSystem,
    signOut,
    toasts,
    dismissToast,
  } = useApp();

  const [showAuth, setShowAuth] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | undefined>(undefined);
  const [receiptOrder, setReceiptOrder] = useState<LaundryOrder | null>(null);
  const [uploadReceiptOrder, setUploadReceiptOrder] = useState<LaundryOrder | null>(null);
  const [quickViewCustomer, setQuickViewCustomer] = useState<Customer | null>(null);
  const [jumpOrderId, setJumpOrderId] = useState<string | null>(null);
  const [advancedSearchQuery, setAdvancedSearchQuery] = useState<string>('');

  const todayDual = useMemo(() => getTodayDualSummary(), []);

  const navItems: NavItem[] = useMemo(() => {
    if (activePortal === 'super_admin') {
      return [
        { id: 'dashboard', label: 'Super Admin', icon: LayoutDashboard },
        { id: 'ai_assistant', label: 'AI Assistant', icon: Bot },
        { id: 'search', label: 'Smart Search', icon: Search },
        { id: 'branches', label: 'Branches', icon: Building2 },
        { id: 'orders', label: 'Laundry Orders', icon: ShoppingBag },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'pricing', label: 'Categories & Prices', icon: Tag },
        { id: 'accounting', label: 'Payments & Reports', icon: Wallet },
        { id: 'staff', label: 'Employees & RBAC', icon: UserCog },
        { id: 'operations', label: 'Supplies & Logs', icon: Boxes },
        { id: 'settings', label: 'System Settings', icon: Settings },
      ];
    }
    if (activePortal === 'branch_admin') {
      return [
        { id: 'dashboard', label: 'Branch Dashboard', icon: LayoutDashboard },
        { id: 'ai_assistant', label: 'AI Assistant', icon: Bot },
        { id: 'search', label: 'Smart Search', icon: Search },
        { id: 'orders', label: 'Branch Orders', icon: ShoppingBag },
        { id: 'customers', label: 'Branch Customers', icon: Users },
        { id: 'accounting', label: 'Receipts & Finance', icon: Wallet },
        { id: 'staff', label: 'Branch Employees', icon: UserCog },
        { id: 'operations', label: 'Supplies & Alerts', icon: Boxes },
      ];
    }
    if (activePortal === 'employee') {
      return [
        { id: 'dashboard', label: 'Employee Desk', icon: LayoutDashboard },
        { id: 'search', label: 'Smart Search', icon: Search },
        { id: 'orders', label: 'Order Queue', icon: ShoppingBag },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'operations', label: 'Supplies & Alerts', icon: Boxes },
      ];
    }
    if (activePortal === 'accountant') {
      return [
        { id: 'dashboard', label: 'Finance Dashboard', icon: LayoutDashboard },
        { id: 'ai_assistant', label: 'AI Assistant', icon: Bot },
        { id: 'search', label: 'Smart Search', icon: Search },
        { id: 'accounting', label: 'Receipts & Reports', icon: Wallet },
        { id: 'orders', label: 'Orders Billing', icon: ShoppingBag },
      ];
    }
    return [
      { id: 'dashboard', label: 'My Dashboard', icon: LayoutDashboard },
      { id: 'orders', label: 'My Orders', icon: ShoppingBag },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'profile', label: 'Branch & Profile', icon: UserCircle },
    ];
  }, [activePortal]);

  // Ensure activeTab exists when switching portals
  const currentTab = navItems.some((item) => item.id === activeTab) ? activeTab : 'dashboard';

  const unreadNotifs = useMemo(() => {
    if (!firebaseUser) return 0;
    return notifications.filter((n) => !n.isRead && (n.recipientUid === firebaseUser.uid || isAdmin))
      .length;
  }, [notifications, firebaseUser, isAdmin]);

  const assignedBranchName = useMemo(() => {
    const bid = userAccount?.branchId;
    if (!bid) return '';
    return branches.find((b) => b.branchId === bid)?.name || bid;
  }, [userAccount?.branchId, branches]);

  const isBranchLockedUser = !isSuperAdmin && !isAccountant && (isBranchAdmin || isEmployee);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            Connecting to Noh Laundry Cloud...
          </p>
        </div>
      </div>
    );
  }

  // Signed in but email not verified or account suspended -> AuthScreen displays status banner
  if (firebaseUser && (!firebaseUser.emailVerified || !userAccount || userAccount.status !== 'active')) {
    return (
      <AuthScreen
        initialMode="login"
        onBackToLanding={() => {
          void signOut();
          setShowAuth(false);
        }}
      />
    );
  }

  // Unauthenticated -> Public Noh Laundry Landing Page or Sign In / Register screen
  if (!firebaseUser || !userAccount) {
    if (showAuth) {
      return (
        <AuthScreen
          initialMode={authInitialMode}
          onBackToLanding={() => setShowAuth(false)}
        />
      );
    }
    return (
      <LandingPage
        onOpenAuth={(mode) => {
          setAuthInitialMode(mode);
          setShowAuth(true);
        }}
      />
    );
  }

  const openNewOrder = (customerId?: string) => {
    setPreselectedCustomerId(customerId);
    setShowOrderModal(true);
  };

  const handlePortalSwitch = (portal: PortalView) => {
    setActivePortal(portal);
    setActiveTab('dashboard');
    setMobileMenuOpen(false);
  };

  const portalLabel =
    activePortal === 'super_admin'
      ? 'Super Admin'
      : activePortal === 'branch_admin'
        ? 'Branch Admin'
        : activePortal === 'employee'
          ? 'Employee Portal'
          : activePortal === 'accountant'
            ? 'Accountant Portal'
            : 'Customer Portal';

  const currentNavLabel = navItems.find((n) => n.id === currentTab)?.label || 'Dashboard';

  const handleJumpToOrder = (order: LaundryOrder) => {
    setJumpOrderId(order.orderId);
    setActiveTab('orders');
  };

  const handleOpenAdvancedSearch = (q: string) => {
    setAdvancedSearchQuery(q);
    setActiveTab('search');
  };

  const renderMainView = () => {
    if (currentTab === 'dashboard') {
      if (activePortal === 'super_admin') {
        return <AdminDashboard onNewOrder={() => openNewOrder()} onNavigate={setActiveTab} />;
      }
      if (activePortal === 'branch_admin') {
        return (
          <BranchAdminDashboard
            onNewOrder={() => openNewOrder()}
            onNavigate={setActiveTab}
            onOpenReceipt={setReceiptOrder}
          />
        );
      }
      if (activePortal === 'employee') {
        return (
          <StaffDashboard
            onNewOrder={() => openNewOrder()}
            onNavigate={setActiveTab}
            onOpenReceipt={setReceiptOrder}
          />
        );
      }
      if (activePortal === 'accountant') {
        return <AccountantDashboard onNavigate={setActiveTab} />;
      }
      return (
        <CustomerDashboard
          onNewOrder={() => openNewOrder()}
          onNavigate={setActiveTab}
          onOpenReceipt={setReceiptOrder}
          onUploadReceipt={setUploadReceiptOrder}
        />
      );
    }

    if (currentTab === 'ai_assistant' && (isSuperAdmin || isBranchAdmin || isAccountant)) {
      return (
        <AiAssistantModule
          onOpenCustomer={setQuickViewCustomer}
          onOpenOrder={handleJumpToOrder}
          onOpenReceipt={setReceiptOrder}
        />
      );
    }
    if (currentTab === 'search' && activePortal !== 'customer') {
      return (
        <GlobalSearchModule
          initialQuery={advancedSearchQuery}
          onOpenCustomer={setQuickViewCustomer}
          onOpenOrder={handleJumpToOrder}
          onOpenReceipt={setReceiptOrder}
        />
      );
    }
    if (currentTab === 'branches' && isSuperAdmin) {
      return <BranchesModule />;
    }
    if (currentTab === 'orders') {
      return (
        <OrdersModule
          onNewOrder={() => openNewOrder()}
          onOpenReceipt={setReceiptOrder}
          onUploadReceipt={setUploadReceiptOrder}
          initialOrderId={jumpOrderId}
          onClearInitialOrder={() => setJumpOrderId(null)}
        />
      );
    }
    if (currentTab === 'customers') {
      return <CustomersModule onNewOrderForCustomer={(id) => openNewOrder(id)} />;
    }
    if (currentTab === 'pricing' && isSuperAdmin) {
      return <PricingCatalogModule />;
    }
    if (currentTab === 'accounting') {
      return <PaymentsAccountingModule onOpenReceipt={setReceiptOrder} />;
    }
    if (currentTab === 'staff' && (isSuperAdmin || isBranchAdmin)) {
      return <StaffModule />;
    }
    if (currentTab === 'operations') {
      return <OperationsExtrasModule initialTab="inventory" />;
    }
    if (currentTab === 'notifications') {
      return <OperationsExtrasModule initialTab="notifications" />;
    }
    if (currentTab === 'settings' && isSuperAdmin) {
      return <BusinessSettingsModule onNavigate={setActiveTab} />;
    }
    if (currentTab === 'profile') {
      return <CustomerProfileModule />;
    }
    return null;
  };

  const SidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          {settings?.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={settings.businessName || 'Noh Laundry'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <span className="font-display font-bold text-sm text-slate-900 dark:text-slate-100 block truncate">
              {settings?.businessName || 'Noh Laundry'}
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block truncate">
              Multi-Branch Cloud
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 text-slate-500 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Super Admin Portal Preview Switcher */}
      {isSuperAdmin && (
        <div className="px-4 pt-4 pb-2 space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
            Role Portal Preview
          </p>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
            {(
              [
                ['super_admin', 'Super Admin'],
                ['branch_admin', 'Branch Admin'],
                ['employee', 'Employee'],
                ['accountant', 'Accountant'],
                ['customer', 'Customer'],
              ] as [PortalView, string][]
            ).map(([p, label]) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePortalSwitch(p)}
                className={`py-1.5 px-2 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  p === 'customer' ? 'col-span-2' : ''
                } ${
                  activePortal === p
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = currentTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadNotifs > 0 && (
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300">
                  {unreadNotifs}
                </span>
              )}
              {item.id === 'accounting' && pendingReceiptsCount > 0 && (
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300">
                  {pendingReceiptsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {userAccount.fullName}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {userAccount.email} · {userAccount.role.replace(/_/g, ' ')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void signOut();
            setShowAuth(false);
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                {portalLabel}
              </span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          {/* Global Customer & Order Autocomplete Search (Operational Portals) */}
          {activePortal !== 'customer' && (
            <GlobalSearchBar
              onSelectCustomer={setQuickViewCustomer}
              onSelectOrder={handleJumpToOrder}
              onOpenAdvancedSearch={handleOpenAdvancedSearch}
            />
          )}

          <div className="flex items-center gap-2 shrink-0">
            {/* Dual Calendar Switcher (Gregorian / Ethiopian) */}
            <button
              type="button"
              onClick={toggleCalendarSystem}
              title={`Switch calendar (Today: ${todayDual.gregorian} / ${todayDual.ethiopian})`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="hidden xl:inline whitespace-nowrap">
                {calendarSystem === 'ethiopian' ? todayDual.ethiopian : todayDual.gregorian}
              </span>
              <span className="font-mono text-[10px] px-1 py-0.5 rounded bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
                {calendarSystem === 'ethiopian' ? 'EC' : 'GC'}
              </span>
            </button>

            {/* Branch scope control: locked badge for Branch Admin/Employee, switcher for Super Admin/Accountant */}
            {activePortal !== 'customer' && branches.length > 0 && (
              isBranchLockedUser ? (
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-300">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-[160px]">
                    {assignedBranchName || 'Assigned Branch'}
                  </span>
                </div>
              ) : (
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    aria-label="Filter by branch"
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="text-xs font-medium bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none"
                  >
                    <option value="all">All Branches ({branches.length})</option>
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light and dark theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Active Module Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {renderMainView()}
        </main>
      </div>

      {/* Order Registration Modal */}
      {showOrderModal && (
        <OrderFormModal
          preselectedCustomerId={preselectedCustomerId}
          onClose={() => setShowOrderModal(false)}
          onOrderCreated={(createdOrder) => {
            setShowOrderModal(false);
            setReceiptOrder(createdOrder);
          }}
        />
      )}

      {/* Printable & PDF Receipt Modal */}
      {receiptOrder && (
        <ReceiptModal
          order={receiptOrder}
          settings={settings}
          onClose={() => setReceiptOrder(null)}
        />
      )}

      {/* Customer Payment Receipt Upload Modal */}
      {uploadReceiptOrder && (
        <PaymentReceiptUploadModal
          order={uploadReceiptOrder}
          onClose={() => setUploadReceiptOrder(null)}
        />
      )}

      {/* Global Customer Quick-View Modal (from Search & AI Assistant) */}
      {quickViewCustomer && (
        <CustomerQuickViewModal
          customer={quickViewCustomer}
          onClose={() => setQuickViewCustomer(null)}
          onOpenOrder={handleJumpToOrder}
          onOpenReceipt={setReceiptOrder}
          onNewOrderForCustomer={activePortal !== 'customer' ? (id) => openNewOrder(id) : undefined}
        />
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-3 shadow-lg flex items-start justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2">
                {t.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : t.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                )}
                <span className="text-slate-800 dark:text-slate-200">{t.text}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <WorkspaceShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
