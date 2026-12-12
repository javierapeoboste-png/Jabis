# Security Specification — JINGLE STUDIO AI

## 1. Data Invariants
1. **Identity & Ownership**: A user cannot create a `song`, `order`, or `payment` on behalf of another `userId` (`incoming().userId == request.auth.uid`).
2. **PII Isolation**: User email addresses are never stored in `/users/{userId}`; they live in `/users/{userId}/private/info` readable only by the owner or a verified admin.
3. **Privilege Escalation Prevention**: Users creating `/users/{userId}` can only assign `role == 'customer'`. Only verified admins (`javierapeoboste@gmail.com` with `email_verified == true` or active `/admin_users/{uid}`) can manage `/admin_users`, `/settings`, or `/promotions`.
4. **Unlock Integrity**: New songs must be created with `isUnlocked == false`. A song can only transition `isUnlocked: false -> true` atomically alongside a verified `/payments/{orderId}` document (via `existsAfter`) or by an admin, while actual full-length MP3 delivery on `/api/audio/full/:songId` is independently gated by the server's Webpay ledger.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
6. **Immutability**: `userId`, `id`, `createdAt`, `songId`, `buyOrder` cannot be mutated after creation.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Spoofed Admin Role on Signup**: `POST /users/attacker` with `{ role: 'admin', ... }` -> DENIED.
2. **Unverified Email Write**: Creating `/songs/s1` when `email_verified == false` -> DENIED.
3. **Cross-User Song Creation**: Creating `/songs/s1` with `userId: 'victim_uid'` -> DENIED.
4. **Direct Free Unlock on Create**: Creating `/songs/s1` with `isUnlocked: true` -> DENIED.
5. **Direct Free Unlock on Update**: Updating `/songs/s1` setting `isUnlocked: true` without an atomic `/payments/{orderId}` write -> DENIED.
6. **Ghost Field Injection (Shadow Update)**: Updating `/songs/s1` with `{ isUnlocked: true, ghostAdminFlag: true }` -> DENIED.
7. **PII Scraping**: Reading `/users/victim/private/info` as another signed-in user -> DENIED.
8. **Blanket List Scraping**: Listing `/songs` or `/orders` without `userId == request.auth.uid` filter -> DENIED.
9. **Price Tampering**: Non-admin writing to `/settings/commercial` with `{ priceClp: 1 }` -> DENIED.
10. **Client-Forged Timestamp**: Creating `/orders/o1` with `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time` -> DENIED.
11. **Terminal Order Reversal**: Non-admin updating an order with `status: 'paid'` back to `'pending'` -> DENIED.
12. **Resource Poisoning ID**: Creating `/songs/<2000-char-invalid-id>` -> DENIED by `isValidId()`.
