# MessMate Security Architecture

## Authentication & Authorization
1. **Firebase ID Token Verification**: Every protected `/api/*` endpoint verifies the `Authorization: Bearer <idToken>` header using `firebase-admin` (`adminAuth.verifyIdToken`).
2. **PostgreSQL Tenant RBAC (`requireMessRole`)**: Every mess-scoped route queries `mess_members` for `(mess_id, profile_id, is_active = true)` and verifies the caller's role (`mess_owner`, `branch_manager`, `staff`, or `customer`).
3. **Server-Side Super Admin Guard (`requireSuperAdmin`)**: Super Admin routes verify `profiles.platform_role === 'super_admin'` from PostgreSQL.

## QR Attendance Cryptographic Protocol
- `POST /api/customer/qr-pass` issues a 120-second HMAC-SHA256 signed payload containing `{ passId, messId, branchId, customerId, subscriptionId, mealType, nonce, exp }` stored in `qr_passes`.
- `POST /api/attendance/verify-qr` performs constant-time HMAC signature verification (`crypto.timingSafeEqual`), validates expiration, verifies branch and staff authorization, locks `qr_passes` and `meal_credits` rows (`FOR UPDATE`), prevents replay (`consumed_at IS NULL`), and enforces one check-in per `(subscription_id, attendance_date, meal_type)`.

## Payment & Pricing Integrity
- Client-supplied prices are never trusted; `POST /api/customer/subscribe` reads `price_paise` directly from `subscription_plans` inside the transaction.
- Razorpay webhooks (`POST /api/webhooks/razorpay`) verify `x-razorpay-signature` using `RAZORPAY_WEBHOOK_SECRET` and enforce idempotency keys on `payments`.
