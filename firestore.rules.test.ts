/**
 * Phase 0: Dirty Dozen Adversarial Security Test Suite Specification
 * Targets firestore.rules for ClearPress Laundry Management System.
 * Verifies all 12 adversarial payloads against the Eight Pillars of Hardened Rules.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  actorRole: 'customer' | 'staff' | 'accountant' | 'admin' | 'unverified';
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcedByPillar: string;
}

export const dirtyDozenTests: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Self-Assigned Super Admin on Create',
    collection: 'users/cust_uid_1',
    operation: 'create',
    actorRole: 'customer',
    payload: { uid: 'cust_uid_1', email: 'attacker@example.com', fullName: 'Mallory', role: 'super_admin', status: 'active' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Tiered Identity Logic & RBAC Role Guard',
  },
  {
    id: 2,
    name: 'Privilege Escalation via User Update',
    collection: 'users/cust_uid_1',
    operation: 'update',
    actorRole: 'customer',
    payload: { role: 'accountant' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Action-Based Update affectedKeys().hasOnly()',
  },
  {
    id: 3,
    name: 'Shadow / Ghost Field Injection on Customer',
    collection: 'customers/CUST-2026-0099',
    operation: 'create',
    actorRole: 'staff',
    payload: { customerId: 'CUST-2026-0099', isAdminOverride: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Validation Blueprint keys().hasOnly()',
  },
  {
    id: 4,
    name: 'Unverified Email Bootstrapped Admin Spoof',
    collection: 'clothingTypes/type_jacket',
    operation: 'update',
    actorRole: 'unverified',
    payload: { basePrice: 1 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Verified Email Mandate (email_verified == true)',
  },
  {
    id: 5,
    name: 'Cross-Customer PII Read Attempt',
    collection: 'customers/CUST-2026-OTHER',
    operation: 'get',
    actorRole: 'customer',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'PII Isolation (ownerUid == request.auth.uid)',
  },
  {
    id: 6,
    name: 'Customer Tampering with Discount & Paid Status',
    collection: 'orders/ORD-2026-9999',
    operation: 'create',
    actorRole: 'customer',
    payload: { discount: 500, amountPaid: 500, paymentStatus: 'Paid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Customer Order Invariants (discount == 0, amountPaid == 0)',
  },
  {
    id: 7,
    name: 'Staff Altering Order Financial Totals',
    collection: 'orders/ORD-2026-1001',
    operation: 'update',
    actorRole: 'staff',
    payload: { grandTotal: 10, amountPaid: 10, paymentStatus: 'Paid' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Tiered Identity Logic (Staff restricted to workflow fields)',
  },
  {
    id: 8,
    name: 'Financial Ledger Deletion / Tampering',
    collection: 'payments/PAY-2026-0001',
    operation: 'delete',
    actorRole: 'accountant',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Immutable Append-Only Ledger (allow update, delete: if false)',
  },
  {
    id: 9,
    name: 'Orphaned Payment for Non-Existent Order',
    collection: 'payments/PAY-FAKE-01',
    operation: 'create',
    actorRole: 'accountant',
    payload: { orderId: 'ORD-DOES-NOT-EXIST', amount: 250, type: 'payment' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Global Consistency Invariant (exists(orders/orderId))',
  },
  {
    id: 10,
    name: 'Staff Modifying Terminal Delivered Order',
    collection: 'orders/ORD-DELIVERED',
    operation: 'update',
    actorRole: 'staff',
    payload: { status: 'Washing in Progress' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Terminal State Locking',
  },
  {
    id: 11,
    name: 'Backdated Client Timestamp on Expense',
    collection: 'expenses/EXP-2026-01',
    operation: 'create',
    actorRole: 'accountant',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Temporal Integrity (createdAt == request.time)',
  },
  {
    id: 12,
    name: 'ID Poisoning & Unbounded Array DoS',
    collection: `orders/${'A'.repeat(200)}`,
    operation: 'create',
    actorRole: 'staff',
    payload: { items: Array.from({ length: 60 }, () => ({ quantity: 1 })) },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcedByPillar: 'Path Variable Hardening & Total Array Guarding',
  },
];
