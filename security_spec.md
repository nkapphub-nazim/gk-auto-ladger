# GK Auto Ledger — Security Rules Specification

## 1. Data Invariants
1. Every document across all collections is strictly nested under `/users/{uid}` and carries `ownerUid == uid`.
2. Only the authenticated owner (`request.auth != null && request.auth.uid == uid`) may read, list, create, update, or delete data under `/users/{uid}`.
3. No unauthenticated access or cross-tenant reads/writes are permitted anywhere.
4. `ownerUid` and `createdAt` are immutable on updates.
5. `editHistory` records are strictly append-only (cannot be modified or deleted by client updates) to preserve the audit trail of corrections and reversals.
6. Payment transactions cannot be deleted — only reversed via a status update (`isReversed: true`, `reversedReason`) with timestamp update, preserving full accounting integrity.
7. All strings have explicit `.size()` upper bounds, all arrays (`lineItems`, `photos`, `changes`) are strictly bounded (`<= 30`, `<= 12`, `<= 40`), and all path IDs match `^[a-zA-Z0-9_\-]+$` with max length 128.
8. `billAmount >= 0`, `totalPaid >= 0`, `dueAmount >= 0`, `amount > 0` on payments.

## 2. Dirty Dozen Adversarial Payloads
1. Cross-user read on `/users/{otherUid}/entries/{id}` -> PERMISSION_DENIED.
2. Cross-user list on `/users/{otherUid}/payments` -> PERMISSION_DENIED.
3. Unauthenticated create on `/users/{uid}/entries/e1` -> PERMISSION_DENIED.
4. Spoofed `ownerUid` mismatch (`ownerUid != request.auth.uid`) -> PERMISSION_DENIED.
5. Shadow field injection (`isAdmin: true` or `extraField: "hack"`) -> PERMISSION_DENIED.
6. Oversized document ID (`'a'.repeat(200)`) -> PERMISSION_DENIED.
7. Oversized `remarks` (`'x'.repeat(2000)`) -> PERMISSION_DENIED.
8. Negative payment amount (`amount: -500`) -> PERMISSION_DENIED.
9. Unbounded `photos` array (length > 12) -> PERMISSION_DENIED.
10. Deleting or mutating an `editHistory` audit record -> PERMISSION_DENIED.
11. Deleting a `payment` record instead of reversing -> PERMISSION_DENIED.
12. Mutating immutable `ownerUid` or `createdAt` on update -> PERMISSION_DENIED.
