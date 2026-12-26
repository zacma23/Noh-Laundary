import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { bootstrapInitialData, logActivity } from '../lib/bootstrap';
import { setGlobalCalendarSystem } from '../lib/helpers';
import {
  ActivityLog,
  AiLog,
  AiSettings,
  Branch,
  BusinessSettings,
  CalendarSystem,
  ClothingType,
  Customer,
  CustomerFeedback,
  ExpenseRecord,
  InventoryItem,
  LaundryOrder,
  LaundryService,
  NotificationItem,
  PaymentReceiptSubmission,
  PaymentRecord,
  PortalView,
  StaffMember,
  UserAccount,
  UserRole,
} from '../types';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  authReady: boolean;
  dataLoading: boolean;
  isSuperAdmin: boolean;
  isBranchAdmin: boolean;
  isAdmin: boolean;
  isEmployee: boolean;
  isStaff: boolean;
  isAccountant: boolean;
  isCustomer: boolean;
  activePortal: PortalView;
  setActivePortal: (portal: PortalView) => void;
  selectedBranchId: string;
  setSelectedBranchId: (id: string) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  calendarSystem: CalendarSystem;
  setCalendarSystem: (cal: CalendarSystem) => void;
  toggleCalendarSystem: () => void;

  // Collections
  settings: BusinessSettings | null;
  aiSettings: AiSettings | null;
  aiLogs: AiLog[];
  branches: Branch[];
  clothingTypes: ClothingType[];
  laundryServices: LaundryService[];
  customers: Customer[];
  orders: LaundryOrder[];
  payments: PaymentRecord[];
  paymentReceipts: PaymentReceiptSubmission[];
  expenses: ExpenseRecord[];
  staffList: StaffMember[];
  usersList: UserAccount[];
  notifications: NotificationItem[];
  inventory: InventoryItem[];
  feedbackList: CustomerFeedback[];
  activityLogs: ActivityLog[];

  // Derived branch-filtered collections
  filteredOrders: LaundryOrder[];
  filteredCustomers: Customer[];
  filteredPayments: PaymentRecord[];
  filteredPaymentReceipts: PaymentReceiptSubmission[];
  filteredExpenses: ExpenseRecord[];
  filteredInventory: InventoryItem[];
  filteredStaffList: StaffMember[];
  pendingReceiptsCount: number;
  myCustomerProfile: Customer | null;

  // Auth actions
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;

  // Toast feedback
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } | null }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const aMs = a.createdAt?.toMillis?.() ?? 0;
    const bMs = b.createdAt?.toMillis?.() ?? 0;
    return bMs - aMs;
  });
}

function getDefaultPortalForRole(role: UserRole): PortalView {
  if (role === 'super_admin') return 'super_admin';
  if (role === 'branch_admin' || role === 'admin') return 'branch_admin';
  if (role === 'employee' || role === 'staff') return 'employee';
  if (role === 'accountant') return 'accountant';
  return 'customer';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [activePortal, setActivePortal] = useState<PortalView>('customer');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('nohlaundry_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  const [calendarSystem, setCalendarSystemState] = useState<CalendarSystem>(() => {
    try {
      const saved = localStorage.getItem('nohlaundry_calendar');
      if (saved === 'ethiopian' || saved === 'gregorian') {
        setGlobalCalendarSystem(saved);
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'gregorian';
  });

  // Firestore synced collections
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [aiSettings, setAiSettings] = useState<AiSettings | null>(null);
  const [aiLogs, setAiLogs] = useState<AiLog[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [clothingTypes, setClothingTypes] = useState<ClothingType[]>([]);
  const [laundryServices, setLaundryServices] = useState<LaundryService[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<LaundryOrder[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paymentReceipts, setPaymentReceipts] = useState<PaymentReceiptSubmission[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [usersList, setUsersList] = useState<UserAccount[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [feedbackList, setFeedbackList] = useState<CustomerFeedback[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('nohlaundry_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const setCalendarSystem = (cal: CalendarSystem) => {
    setGlobalCalendarSystem(cal);
    setCalendarSystemState(cal);
    try {
      localStorage.setItem('nohlaundry_calendar', cal);
    } catch {
      // ignore
    }
  };

  const toggleCalendarSystem = () => {
    setCalendarSystem(calendarSystem === 'gregorian' ? 'ethiopian' : 'gregorian');
  };

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const pushToast = (type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Auth state listener + user profile sync
  useEffect(() => {
    let unsubUserDoc: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }

      setFirebaseUser(user);

      if (!user) {
        setUserAccount(null);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setUserAccount(null);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        const isBootstrapped =
          user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

        if (!snap.exists()) {
          const initialRole: UserRole = isBootstrapped ? 'super_admin' : 'customer';
          const displayName = (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120);
          await setDoc(userRef, {
            uid: user.uid,
            email: (user.email || '').slice(0, 200),
            fullName: displayName,
            phone: '',
            altPhone: '',
            address: '',
            role: initialRole,
            status: 'active',
            branchId: 'branch_main',
            permissions: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (isBootstrapped) {
            await bootstrapInitialData(user.uid, displayName);
            await logActivity({
              actorUid: user.uid,
              actorName: displayName,
              actorRole: 'super_admin',
              action: 'System Initialized',
              entityType: 'system',
              entityId: 'bootstrap',
              details: 'Initialized Noh Laundry branches, catalog, services, and business settings.',
            });
          }
        } else if (isBootstrapped) {
          const data = snap.data() as UserAccount;
          await bootstrapInitialData(user.uid, data.fullName || 'Super Admin');
        }

        unsubUserDoc = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              const acct = docSnap.data() as UserAccount;
              setUserAccount(acct);
              setActivePortal((prev) => {
                if (acct.role === 'super_admin') {
                  return prev === 'customer' ? 'super_admin' : prev;
                }
                return getDefaultPortalForRole(acct.role);
              });
              // Lock branch selector for branch-scoped roles
              if (
                acct.role === 'branch_admin' ||
                acct.role === 'admin' ||
                acct.role === 'employee' ||
                acct.role === 'staff'
              ) {
                setSelectedBranchId(acct.branchId || 'branch_main');
              }
            }
            setAuthReady(true);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          }
        );
      } catch (err) {
        setAuthReady(true);
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }
    });

    return () => {
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  const isSuperAdmin = Boolean(
    userAccount && userAccount.status === 'active' && userAccount.role === 'super_admin'
  );
  const isBranchAdmin = Boolean(
    userAccount &&
      userAccount.status === 'active' &&
      (userAccount.role === 'branch_admin' || userAccount.role === 'admin')
  );
  const isAdmin = isSuperAdmin || isBranchAdmin;
  const isEmployee = Boolean(
    userAccount &&
      userAccount.status === 'active' &&
      (userAccount.role === 'employee' || userAccount.role === 'staff')
  );
  const isStaff = isEmployee;
  const isAccountant = Boolean(
    userAccount && userAccount.status === 'active' && userAccount.role === 'accountant'
  );
  const isCustomer = Boolean(
    userAccount && userAccount.status === 'active' && userAccount.role === 'customer'
  );
  const isCompanyWide = isSuperAdmin || isAccountant;
  const isBranchScoped = isBranchAdmin || isEmployee;
  const isOperational = isCompanyWide || isBranchScoped;
  const assignedBranch = userAccount?.branchId || 'branch_main';

  // Real-time Firestore subscriptions strictly matching firestore.rules
  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !userAccount || userAccount.status !== 'active') {
      setSettings(null);
      setAiSettings(null);
      setAiLogs([]);
      setBranches([]);
      setClothingTypes([]);
      setLaundryServices([]);
      setCustomers([]);
      setOrders([]);
      setPayments([]);
      setPaymentReceipts([]);
      setExpenses([]);
      setStaffList([]);
      setUsersList([]);
      setNotifications([]);
      setInventory([]);
      setFeedbackList([]);
      setActivityLogs([]);
      return;
    }

    setDataLoading(true);
    const unsubs: (() => void)[] = [];

    // 1. Business Settings (all verified users can read 'main')
    unsubs.push(
      onSnapshot(
        doc(db, 'businessSettings', 'main'),
        (snap) => {
          setSettings(snap.exists() ? (snap.data() as BusinessSettings) : null);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'businessSettings/main')
      )
    );

    // 2. Branches
    const branchesQuery =
      isCompanyWide || isBranchAdmin
        ? collection(db, 'branches')
        : query(collection(db, 'branches'), where('isActive', '==', true));
    unsubs.push(
      onSnapshot(
        branchesQuery,
        (snap) => {
          setBranches(snap.docs.map((d) => d.data() as Branch));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'branches')
      )
    );

    // 3. Clothing Types
    const ctQuery = isOperational
      ? collection(db, 'clothingTypes')
      : query(collection(db, 'clothingTypes'), where('isActive', '==', true));
    unsubs.push(
      onSnapshot(
        ctQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as ClothingType)
            .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
          setClothingTypes(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clothingTypes')
      )
    );

    // 4. Laundry Services
    const srvQuery = isOperational
      ? collection(db, 'laundryServices')
      : query(collection(db, 'laundryServices'), where('isActive', '==', true));
    unsubs.push(
      onSnapshot(
        srvQuery,
        (snap) => {
          setLaundryServices(snap.docs.map((d) => d.data() as LaundryService));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'laundryServices')
      )
    );

    // 5. Customers (company-wide, branch-scoped, or own)
    const custQuery = isCompanyWide
      ? collection(db, 'customers')
      : isBranchScoped
        ? query(collection(db, 'customers'), where('branchId', '==', assignedBranch))
        : query(collection(db, 'customers'), where('ownerUid', '==', firebaseUser.uid));
    unsubs.push(
      onSnapshot(
        custQuery,
        (snap) => {
          setCustomers(sortByCreatedDesc(snap.docs.map((d) => d.data() as Customer)));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'customers')
      )
    );

    // 6. Orders (company-wide, branch-scoped, or own)
    const ordersQuery = isCompanyWide
      ? collection(db, 'orders')
      : isBranchScoped
        ? query(collection(db, 'orders'), where('branchId', '==', assignedBranch))
        : query(collection(db, 'orders'), where('customerUid', '==', firebaseUser.uid));
    unsubs.push(
      onSnapshot(
        ordersQuery,
        (snap) => {
          setOrders(sortByCreatedDesc(snap.docs.map((d) => d.data() as LaundryOrder)));
          setDataLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
      )
    );

    // 7. Payments (Super Admin, Accountant, Branch Admin own branch, or Customer own)
    if (isCompanyWide || isBranchAdmin || isCustomer) {
      const payQuery = isCompanyWide
        ? collection(db, 'payments')
        : isBranchAdmin
          ? query(collection(db, 'payments'), where('branchId', '==', assignedBranch))
          : query(collection(db, 'payments'), where('customerUid', '==', firebaseUser.uid));
      unsubs.push(
        onSnapshot(
          payQuery,
          (snap) => {
            setPayments(sortByCreatedDesc(snap.docs.map((d) => d.data() as PaymentRecord)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );
    }

    // 8. Payment Receipts (Super Admin, Accountant, Branch Admin own branch, or Customer own)
    if (isCompanyWide || isBranchAdmin || isCustomer) {
      const recQuery = isCompanyWide
        ? collection(db, 'paymentReceipts')
        : isBranchAdmin
          ? query(collection(db, 'paymentReceipts'), where('branchId', '==', assignedBranch))
          : query(collection(db, 'paymentReceipts'), where('customerUid', '==', firebaseUser.uid));
      unsubs.push(
        onSnapshot(
          recQuery,
          (snap) => {
            setPaymentReceipts(
              sortByCreatedDesc(snap.docs.map((d) => d.data() as PaymentReceiptSubmission))
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'paymentReceipts')
        )
      );
    }

    // 9. Expenses (Super Admin, Accountant, Branch Admin own branch)
    if (isCompanyWide || isBranchAdmin) {
      const expQuery = isCompanyWide
        ? collection(db, 'expenses')
        : query(collection(db, 'expenses'), where('branchId', '==', assignedBranch));
      unsubs.push(
        onSnapshot(
          expQuery,
          (snap) => {
            setExpenses(sortByCreatedDesc(snap.docs.map((d) => d.data() as ExpenseRecord)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
        )
      );
    }

    // 10. Notifications
    const notifQuery = isCompanyWide
      ? collection(db, 'notifications')
      : isBranchScoped
        ? query(collection(db, 'notifications'), where('branchId', '==', assignedBranch))
        : query(collection(db, 'notifications'), where('recipientUid', '==', firebaseUser.uid));
    unsubs.push(
      onSnapshot(
        notifQuery,
        (snap) => {
          setNotifications(sortByCreatedDesc(snap.docs.map((d) => d.data() as NotificationItem)));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    // 11. Inventory (Operational only, branch-scoped for Branch Admin / Employee)
    if (isOperational) {
      const invQuery = isCompanyWide
        ? collection(db, 'inventory')
        : query(collection(db, 'inventory'), where('branchId', '==', assignedBranch));
      unsubs.push(
        onSnapshot(
          invQuery,
          (snap) => {
            setInventory(snap.docs.map((d) => d.data() as InventoryItem));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'inventory')
        )
      );
    }

    // 12. Feedback
    if (isSuperAdmin || isBranchAdmin || isEmployee || isCustomer) {
      const fbQuery =
        isSuperAdmin || isBranchAdmin || isEmployee
          ? collection(db, 'feedback')
          : query(collection(db, 'feedback'), where('customerUid', '==', firebaseUser.uid));
      unsubs.push(
        onSnapshot(
          fbQuery,
          (snap) => {
            setFeedbackList(sortByCreatedDesc(snap.docs.map((d) => d.data() as CustomerFeedback)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'feedback')
        )
      );
    }

    // 13. Staff (Super Admin all; Branch Admin own branch; Employee own profile)
    if (isSuperAdmin || isBranchAdmin || isEmployee) {
      const staffQuery = isSuperAdmin
        ? collection(db, 'staff')
        : isBranchAdmin
          ? query(collection(db, 'staff'), where('branchId', '==', assignedBranch))
          : query(collection(db, 'staff'), where('uid', '==', firebaseUser.uid));
      unsubs.push(
        onSnapshot(
          staffQuery,
          (snap) => {
            setStaffList(sortByCreatedDesc(snap.docs.map((d) => d.data() as StaffMember)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
        )
      );
    }

    // 14. Users (Super Admin only)
    if (isSuperAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            setUsersList(sortByCreatedDesc(snap.docs.map((d) => d.data() as UserAccount)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    }

    // 15. Activity Logs (Super Admin all; Branch Admin own branch)
    if (isSuperAdmin || isBranchAdmin) {
      const logsQuery = isSuperAdmin
        ? collection(db, 'activityLogs')
        : query(collection(db, 'activityLogs'), where('branchId', '==', assignedBranch));
      unsubs.push(
        onSnapshot(
          logsQuery,
          (snap) => {
            setActivityLogs(sortByCreatedDesc(snap.docs.map((d) => d.data() as ActivityLog)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
        )
      );
    }

    // 16. AI Settings (Super Admin, Branch Admin, Accountant)
    if (isSuperAdmin || isBranchAdmin || isAccountant) {
      unsubs.push(
        onSnapshot(
          doc(db, 'aiSettings', 'main'),
          (snap) => {
            setAiSettings(snap.exists() ? (snap.data() as AiSettings) : null);
          },
          (err) => handleFirestoreError(err, OperationType.GET, 'aiSettings/main')
        )
      );
    }

    // 17. AI Usage & Error Logs (Super Admin all; Branch Admin own branch)
    if (isSuperAdmin || isBranchAdmin) {
      const aiLogsQuery = isSuperAdmin
        ? collection(db, 'aiLogs')
        : query(collection(db, 'aiLogs'), where('branchId', '==', assignedBranch));
      unsubs.push(
        onSnapshot(
          aiLogsQuery,
          (snap) => {
            setAiLogs(sortByCreatedDesc(snap.docs.map((d) => d.data() as AiLog)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'aiLogs')
        )
      );
    }

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [
    authReady,
    firebaseUser,
    userAccount,
    isSuperAdmin,
    isBranchAdmin,
    isEmployee,
    isAccountant,
    isCustomer,
    isCompanyWide,
    isBranchScoped,
    isOperational,
    assignedBranch,
  ]);

  // Derived branch-filtered collections
  const filteredOrders = useMemo(
    () =>
      selectedBranchId === 'all'
        ? orders
        : orders.filter((o) => o.branchId === selectedBranchId),
    [orders, selectedBranchId]
  );

  const filteredCustomers = useMemo(
    () =>
      selectedBranchId === 'all'
        ? customers
        : customers.filter((c) => c.branchId === selectedBranchId),
    [customers, selectedBranchId]
  );

  const filteredPayments = useMemo(
    () =>
      selectedBranchId === 'all'
        ? payments
        : payments.filter((p) => p.branchId === selectedBranchId),
    [payments, selectedBranchId]
  );

  const filteredPaymentReceipts = useMemo(
    () =>
      selectedBranchId === 'all'
        ? paymentReceipts
        : paymentReceipts.filter((r) => r.branchId === selectedBranchId),
    [paymentReceipts, selectedBranchId]
  );

  const filteredExpenses = useMemo(
    () =>
      selectedBranchId === 'all'
        ? expenses
        : expenses.filter((e) => e.branchId === selectedBranchId),
    [expenses, selectedBranchId]
  );

  const filteredInventory = useMemo(
    () =>
      selectedBranchId === 'all'
        ? inventory
        : inventory.filter((i) => i.branchId === selectedBranchId),
    [inventory, selectedBranchId]
  );

  const filteredStaffList = useMemo(
    () =>
      selectedBranchId === 'all'
        ? staffList
        : staffList.filter((s) => s.branchId === selectedBranchId),
    [staffList, selectedBranchId]
  );

  const pendingReceiptsCount = useMemo(
    () =>
      filteredPaymentReceipts.filter(
        (r) => r.status === 'Payment Submitted' || r.status === 'Under Verification'
      ).length,
    [filteredPaymentReceipts]
  );

  const myCustomerProfile = useMemo(() => {
    if (!firebaseUser) return null;
    return customers.find((c) => c.ownerUid === firebaseUser.uid) ?? null;
  }, [customers, firebaseUser]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
  };

  const registerWithEmail = async (fullName: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: fullName });
    await sendEmailVerification(cred.user);
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const value: AppContextValue = {
    firebaseUser,
    userAccount,
    authReady,
    dataLoading,
    isSuperAdmin,
    isBranchAdmin,
    isAdmin,
    isEmployee,
    isStaff,
    isAccountant,
    isCustomer,
    activePortal,
    setActivePortal,
    selectedBranchId,
    setSelectedBranchId,
    theme,
    toggleTheme,
    calendarSystem,
    setCalendarSystem,
    toggleCalendarSystem,
    settings,
    aiSettings,
    aiLogs,
    branches,
    clothingTypes,
    laundryServices,
    customers,
    orders,
    payments,
    paymentReceipts,
    expenses,
    staffList,
    usersList,
    notifications,
    inventory,
    feedbackList,
    activityLogs,
    filteredOrders,
    filteredCustomers,
    filteredPayments,
    filteredPaymentReceipts,
    filteredExpenses,
    filteredInventory,
    filteredStaffList,
    pendingReceiptsCount,
    myCustomerProfile,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    signOut,
    toasts,
    pushToast,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
