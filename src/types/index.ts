import { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'super_admin'
  | 'branch_admin'
  | 'admin'
  | 'employee'
  | 'staff'
  | 'accountant'
  | 'customer';

export type PortalView = 'super_admin' | 'branch_admin' | 'employee' | 'accountant' | 'customer';
export type AccountStatus = 'active' | 'suspended';

export type OrderStatus =
  | 'Order Received'
  | 'Payment Pending'
  | 'Payment Verified'
  | 'Washing'
  | 'Drying'
  | 'Finished'
  | 'Ready for Pickup'
  | 'Collected'
  | 'Cancelled';

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  'Order Received',
  'Payment Pending',
  'Payment Verified',
  'Washing',
  'Drying',
  'Finished',
  'Ready for Pickup',
  'Collected',
];

export const ALL_ORDER_STATUSES: OrderStatus[] = [...ORDER_STATUS_FLOW, 'Cancelled'];

export type PaymentStatus =
  | 'Unpaid'
  | 'Payment Submitted'
  | 'Under Verification'
  | 'Partially Paid'
  | 'Approved / Paid'
  | 'Paid'
  | 'Rejected'
  | 'Refunded';

export type PaymentType = 'payment' | 'refund';
export type ReceiptReviewStatus =
  | 'Payment Submitted'
  | 'Under Verification'
  | 'Approved'
  | 'Rejected';

export type NotificationEventType =
  | 'order_registered'
  | 'order_received'
  | 'washing_started'
  | 'ready_for_collection'
  | 'payment_confirmed'
  | 'payment_rejected'
  | 'delivery_confirmed';

export interface UserAccount {
  uid: string;
  email: string;
  fullName: string;
  phone?: string;
  altPhone?: string;
  address?: string;
  role: UserRole;
  status: AccountStatus;
  branchId?: string;
  permissions?: string[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Branch {
  branchId: string;
  name: string;
  code: string;
  address: string;
  phone: string;
  email?: string;
  description?: string;
  operatingHours?: string;
  managerName?: string;
  isActive: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface NotificationConfig {
  smsEnabled: boolean;
  emailEnabled: boolean;
  providerName: string;
  senderId: string;
  templates: Record<NotificationEventType, string>;
}

export interface BusinessSettings {
  businessName: string;
  tagline?: string;
  phone: string;
  email: string;
  address: string;
  logoUrl?: string;
  currencyCode: string;
  currencySymbol: string;
  taxRate?: number;
  defaultDiscountRate?: number;
  loyaltyPointsPer100?: number;
  loyaltyPointValue?: number;
  paymentMethods: string[];
  paymentInstructions?: string;
  defaultCalendar?: CalendarSystem;
  notificationConfig?: NotificationConfig;
  updatedBy?: string;
  updatedAt: Timestamp | null;
}

export interface ClothingType {
  typeId: string;
  name: string;
  category: string;
  basePrice: number;
  isActive: boolean;
  sortOrder: number;
  description?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LaundryService {
  serviceId: string;
  name: string;
  description?: string;
  priceMultiplier: number;
  flatSurcharge: number;
  expectedHours: number;
  isExpress: boolean;
  isActive: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Customer {
  customerId: string;
  ownerUid: string;
  fullName: string;
  phone: string;
  normalizedPhone: string;
  altPhone?: string;
  email?: string;
  address: string;
  branchId: string;
  status?: AccountStatus;
  loyaltyPoints: number;
  totalOrders: number;
  totalSpent: number;
  createdByUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StaffMember {
  staffId: string;
  uid?: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'branch_admin' | 'admin' | 'employee' | 'staff' | 'accountant';
  branchId: string;
  status: AccountStatus;
  permissions: string[];
  ordersHandled: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface OrderLineItem {
  clothingTypeId: string;
  clothingTypeName: string;
  quantity: number;
  baseUnitPrice: number;
  unitPrice: number;
  lineTotal: number;
}

export interface OrderStatusHistoryEntry {
  previousStatus?: OrderStatus | string;
  status: OrderStatus | string;
  timestamp: string;
  updatedByUid: string;
  updatedByName: string;
  note?: string;
}

export interface LaundryOrder {
  orderId: string;
  trackingNumber: string;
  receiptNumber: string;
  branchId: string;
  customerId: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  serviceId: string;
  serviceName: string;
  serviceMultiplier: number;
  serviceSurcharge: number;
  items: OrderLineItem[];
  subtotal: number;
  additionalCharges: number;
  discount: number;
  grandTotal: number;
  amountPaid: number;
  remainingBalance: number;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  specialInstructions: string;
  registrationDate: string;
  expectedDeliveryDate: string;
  assignedStaffUid?: string;
  assignedStaffName?: string;
  createdByUid: string;
  createdByName: string;
  statusHistory: OrderStatusHistoryEntry[];
  completedAt?: string;
  collectedAt?: string;
  customerConfirmed: boolean;
  readyNotificationSent?: boolean;
  currencyCode: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PaymentRecord {
  paymentId: string;
  receiptNumber: string;
  orderId: string;
  trackingNumber: string;
  branchId: string;
  customerId: string;
  customerUid: string;
  customerName: string;
  amount: number;
  type: PaymentType;
  method: string;
  referenceNumber?: string;
  notes?: string;
  recordedByUid: string;
  recordedByName: string;
  recordedByRole: string;
  currencyCode: string;
  paymentDate: string;
  createdAt: Timestamp | null;
}

export interface PaymentReceiptSubmission {
  receiptId: string;
  orderId: string;
  trackingNumber: string;
  branchId: string;
  customerId: string;
  customerUid: string;
  customerName: string;
  amount: number;
  method: string;
  paymentReference: string;
  receiptFileUrl: string;
  receiptFileName: string;
  receiptFileType: 'image' | 'pdf';
  notes?: string;
  status: ReceiptReviewStatus;
  rejectionReason?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  currencyCode: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ExpenseRecord {
  expenseId: string;
  branchId: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  vendor?: string;
  expenseDate: string;
  recordedByUid: string;
  recordedByName: string;
  currencyCode: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface NotificationItem {
  notificationId: string;
  recipientUid: string;
  customerId: string;
  customerPhone?: string;
  branchId?: string;
  orderId: string;
  trackingNumber: string;
  eventType: NotificationEventType;
  channel: 'in_app' | 'sms' | 'email';
  title: string;
  message: string;
  isRead: boolean;
  deliveryStatus: 'queued' | 'sent' | 'delivered';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface InventoryItem {
  itemId: string;
  branchId: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  reorderLevel: number;
  unitCost: number;
  lastRestockedAt?: string;
  updatedByName?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CustomerFeedback {
  feedbackId: string;
  orderId: string;
  customerId: string;
  customerUid: string;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: Timestamp | null;
}

export interface ActivityLog {
  logId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  branchId?: string;
  createdAt: Timestamp | null;
}

export type CalendarSystem = 'gregorian' | 'ethiopian';

export type AiModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface AiSettings {
  enabled: boolean;
  provider: string;
  model: AiModelId;
  assistantName: string;
  systemInstructions?: string;
  readOnlyMode: boolean;
  updatedBy?: string;
  updatedAt: Timestamp | null;
}

export interface AiLog {
  logId: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  branchId?: string;
  promptSummary: string;
  model: string;
  toolsUsed: string[];
  status: 'success' | 'error' | 'blocked';
  errorMessage?: string;
  latencyMs: number;
  createdAt: Timestamp | null;
}

export interface AiSummaryStat {
  label: string;
  value: string;
  detail?: string;
}

export interface AiChartPoint {
  name: string;
  value: number;
  secondaryValue?: number;
}

export interface AiOrderResultRow {
  orderId: string;
  trackingNumber: string;
  receiptNumber: string;
  branchId: string;
  branchName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  serviceName: string;
  status: string;
  paymentStatus: string;
  grandTotal: number;
  amountPaid: number;
  remainingBalance: number;
  currencyCode: string;
  assignedStaffName: string;
  registrationDate: string;
  expectedDeliveryDate: string;
  collectedAt?: string;
  isDelayed: boolean;
}

export interface AiCustomerResultRow {
  customerId: string;
  fullName: string;
  phone: string;
  email?: string;
  branchId: string;
  branchName: string;
  status: string;
  registeredAt: string;
  totalOrders: number;
  activeOrdersCount: number;
  totalSpent: number;
  outstandingBalance: number;
}

export interface AiBranchMetricRow {
  branchId: string;
  branchName: string;
  code: string;
  isActive: boolean;
  customersCount: number;
  ordersCount: number;
  pendingOrdersCount: number;
  readyForPickupCount: number;
  revenue: number;
  outstandingBalance: number;
}

export interface AiEmployeeMetricRow {
  staffId: string;
  uid?: string;
  fullName: string;
  role: string;
  branchId: string;
  branchName: string;
  assignedOrders: number;
  unfinishedOrders: number;
  completedOrders: number;
}

export interface AiReceiptResultRow {
  receiptId: string;
  orderId: string;
  trackingNumber: string;
  customerName: string;
  branchName: string;
  amount: number;
  method: string;
  paymentReference: string;
  status: string;
  currencyCode: string;
}

export interface AiStructuredResults {
  resultType?: 'orders' | 'customers' | 'branches' | 'employees' | 'receipts' | 'mixed';
  summaryStats?: AiSummaryStat[];
  orders?: AiOrderResultRow[];
  customers?: AiCustomerResultRow[];
  branches?: AiBranchMetricRow[];
  employees?: AiEmployeeMetricRow[];
  receipts?: AiReceiptResultRow[];
  chart?: {
    title: string;
    metricLabel: string;
    data: AiChartPoint[];
  };
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  toolsUsed?: string[];
  results?: AiStructuredResults;
  error?: boolean;
}

export interface DateRangeFilter {
  preset: 'all' | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year' | 'custom';
  startIso?: string;
  endIso?: string;
  dateField?: 'registration' | 'collection';
}


export const STAFF_PERMISSIONS_LIST = [
  'register_customers',
  'create_orders',
  'assign_orders',
  'update_order_status',
  'mark_collected',
  'approve_receipts',
  'print_receipts',
  'manage_inventory',
  'view_feedback',
  'record_payments',
  'manage_expenses',
  'export_reports',
] as const;

export const EXPENSE_CATEGORIES = [
  'Detergents & Supplies',
  'Electricity & Water',
  'Rent',
  'Salaries',
  'Equipment Maintenance',
  'Delivery & Transport',
  'Marketing',
  'Other',
] as const;
