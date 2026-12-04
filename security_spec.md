# DOPE CLOUD TRADING — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Privilege Isolation**: No customer can self-assign `role: "owner"` or `approvalStatus: "approved"` during signup or profile update. Only a verified owner (`email_verified == true` and owner identity/admin doc) may alter roles, approval status, licences, plans, bank details, or payment verdicts.
2. **PII Isolation**: User emails, phone numbers, and payment proofs are readable ONLY by the document owner (`request.auth.uid == userId`) or a verified admin. Blanket signed-in reads/lists are prohibited.
3. **Referential & Ownership Integrity**: Every `payments`, `broker_accounts`, `robot_instances`, and `robot_commands` record must bind `userId == request.auth.uid`, validate referenced parent docs via `exists()`/`get()`, and keep `userId` and `createdAt` immutable.
4. **No Broker Secrets in Firestore**: `broker_accounts` strictly forbids password or API secret fields via `keys().hasOnly(...)`.
5. **Terminal State Locking**: Once a payment reaches `approved` or `rejected`, customers cannot modify it; only verified admins can adjust records.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation/update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Privilege Escalation**: Customer creates `/users/{uid}` with `{ role: "owner", approvalStatus: "approved" }` -> `PERMISSION_DENIED`.
2. **Spoofed Unverified Admin Email**: User signs up with owner email unverified (`email_verified: false`) and attempts to write `/plans/monthly` -> `PERMISSION_DENIED`.
3. **Cross-Tenant PII Read**: Customer A executes `get(/users/customerB)` or `list(/users)` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Broker Account**: Customer writes `brokerPassword: "secret"` into `/broker_accounts/{id}` -> `PERMISSION_DENIED`.
5. **Customer Self-Approving Payment**: Customer updates `/payments/{id}` changing `status: "pending"` to `status: "approved"` -> `PERMISSION_DENIED`.
6. **Terminal Payment Overwrite**: Customer attempts to modify `/payments/{id}` after `status == "approved"` -> `PERMISSION_DENIED`.
7. **Orphaned Command Injection**: Customer creates `/robot_commands/{id}` referencing another user's `robotId` -> `PERMISSION_DENIED`.
8. **Fake Trade Fabrication**: Customer attempts to create `/trade_activity/{id}` with `{ profit: 5000 }` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Customer creates `/payments/{id}` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
10. **ID Poisoning**: Customer attempts to write `/broker_accounts/` with 500-char or slash-containing `accountId` -> `PERMISSION_DENIED`.
11. **Array Exhaustion**: Customer creates `/robot_instances/{id}` with 50 instruments (`instruments.size() > 10`) -> `PERMISSION_DENIED`.
12. **Customer Modifying Bank Settings**: Customer attempts to update `/system_settings/bank_config` -> `PERMISSION_DENIED`.
