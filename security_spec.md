# Security Specification — ClearPress Laundry Management System

## 1. Data Invariants

1. **Identity & Role Integrity**: Users cannot self-assign `super_admin`, `admin`, `staff`, or `accountant` roles on creation or update. Only the bootstrapped Super Admin (`zekimuluken@gmail.com` with `email_verified == true`) or existing active Admins can assign elevated roles.
2. **PII Isolation**: Customer profiles (`customers/{customerId}`) and user accounts (`users/{uid}`) contain PII (phone, email, address). Access is strictly limited to the record owner or active authorized personnel (Admin, Staff, Accountant where appropriate). Unauthenticated or unrelated customer reads are denied.
3. **Price & Financial Integrity**: Only Admins can create/modify `clothingTypes` and `laundryServices`. Orders enforce `grandTotal == subtotal + additionalCharges - discount` and `remainingBalance == grandTotal - amountPaid` (within floating-point precision tolerance). Customers cannot set discounts, set `amountPaid > 0`, or tamper with payment fields.
4. **Immutable Financial Ledger**: `payments/{paymentId}` and `activityLogs/{logId}` are strictly append-only (`allow update, delete: if false;`). Only Admins and Accountants can record payments or refunds, and every payment MUST reference an existing order via `exists()`.
5. **Terminal State Locking**: Once an order reaches `Delivered / Collected` or `Cancelled`, Staff cannot mutate workflow fields. Only Admins can override terminal order status, and Accountants/Admins can still settle remaining balances or record refunds via strict `affectedKeys().hasOnly(...)` guards.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on writes MUST equal `request.time` (server timestamps).
7. **ID & Payload Bounds**: Every document ID path variable matches `^[a-zA-Z0-9_\-]+$` with length `<= 128`. Every string field has an explicit `.size()` bound and every array field has a strict `.size()` upper bound.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Collection | Malicious Payload / Operation | Expected Result |
|---|---|---|---|---|
| 1 | Self-Assigned Admin Privilege Escalation | `/users/{uid}` | Customer creates profile with `role: "super_admin"` | `PERMISSION_DENIED` |
| 2 | Role Elevation via Update | `/users/{uid}` | Customer updates own doc adding `role: "accountant"` | `PERMISSION_DENIED` |
| 3 | Ghost / Shadow Field Injection | `/customers/{id}` | Staff creates customer with extra key `isAdminOverride: true` | `PERMISSION_DENIED` |
| 4 | Unverified Email Admin Spoof | `/clothingTypes/t1` | Token has `email: "zekimuluken@gmail.com"`, `email_verified: false` | `PERMISSION_DENIED` |
| 5 | Cross-Customer PII Snooping | `/customers/CUST-OTHER` | Customer A reads Customer B's document | `PERMISSION_DENIED` |
| 6 | Customer Price / Payment Tampering | `/orders/ORD-1` | Customer creates order with `amountPaid: 500, paymentStatus: "Paid", discount: 200` | `PERMISSION_DENIED` |
| 7 | Staff Modifying Order Financial Totals | `/orders/ORD-1` | Staff updates `grandTotal: 10, amountPaid: 10` | `PERMISSION_DENIED` |
| 8 | Financial Ledger Erasure | `/payments/PAY-1` | Accountant or Admin attempts `delete` or `update` on a payment record | `PERMISSION_DENIED` |
| 9 | Orphaned Payment Injection | `/payments/PAY-FAKE` | Accountant creates payment referencing non-existent `orderId: "NO-SUCH-ORDER"` | `PERMISSION_DENIED` |
| 10 | Terminal Order Status Hijack | `/orders/ORD-DONE` | Staff updates status on an already `Delivered / Collected` order | `PERMISSION_DENIED` |
| 11 | Client-Forged Timestamp | `/expenses/EXP-1` | Accountant creates expense with backdated client `createdAt` (`!= request.time`) | `PERMISSION_DENIED` |
| 12 | Oversized ID / Array DoS | `/orders/aaaa...200chars` | User writes document with 200-char ID or 60 items in `items` array | `PERMISSION_DENIED` |
