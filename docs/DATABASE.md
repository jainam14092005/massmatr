# MessMate Database Design & ER Diagram

All 23 PostgreSQL tables use `UUID` primary keys (`defaultRandom()`), `timestamp` audit columns, explicit foreign key constraints, composite tenant indexes (`mess_id`, `branch_id`), and minor-unit `integer` paise columns for all monetary amounts.

## Entity Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o{ MESSES : owns
    PROFILES ||--o{ MESS_MEMBERS : holds_role
    MESSES ||--|{ BRANCHES : operates
    MESSES ||--|{ MESS_MEMBERS : scopes_access
    MESSES ||--o{ CUSTOMERS : serves
    BRANCHES ||--o{ CUSTOMERS : assigns
    MESSES ||--o{ STAFF : employs
    BRANCHES ||--o{ STAFF : stations
    MESSES ||--o{ MENU_ITEMS : catalogs
    BRANCHES ||--o{ DAILY_MENUS : publishes
    DAILY_MENUS ||--|{ DAILY_MENU_ITEMS : includes
    MENU_ITEMS ||--o{ DAILY_MENU_ITEMS : referenced_by
    MESSES ||--o{ SUBSCRIPTION_PLANS : defines
    SUBSCRIPTION_PLANS ||--o{ SUBSCRIPTIONS : instantiates
    CUSTOMERS ||--o{ SUBSCRIPTIONS : purchases
    SUBSCRIPTIONS ||--|| MEAL_CREDITS : tracks_atomically
    SUBSCRIPTIONS ||--o{ QR_PASSES : issues_short_lived
    SUBSCRIPTIONS ||--o{ MEAL_ATTENDANCE : records_once_per_meal
    QR_PASSES ||--o| MEAL_ATTENDANCE : verifies
    CUSTOMERS ||--o{ INVOICES : billed_via
    INVOICES ||--o{ PAYMENTS : settled_by
    SAAS_PLANS ||--o{ MESS_SUBSCRIPTIONS : subscribes_owner
    MESSES ||--o{ MESS_SUBSCRIPTIONS : billed_on
    MESSES ||--o{ EXPENSES : logs
    MESSES ||--o{ ANNOUNCEMENTS : broadcasts
    PROFILES ||--o{ NOTIFICATIONS : receives
    PROFILES ||--o{ SUPPORT_TICKETS : submits
    PROFILES ||--o{ AUDIT_LOGS : triggers
```

## Key Integrity Invariants
- **Duplicate Check-in Prevention**: Unique index `(subscription_id, attendance_date, meal_type)` on `meal_attendance`.
- **QR Replay Prevention**: `qr_passes.nonce` unique index + `SELECT ... FOR UPDATE` row lock + `consumed_at` timestamp inside `db.transaction`.
- **Atomic Credit Deduction**: `meal_credits` row locked `FOR UPDATE` in the same transaction as `meal_attendance` insert.
- **Minor-Unit Monetary Arithmetic**: `price_paise`, `amount_paise`, `subtotal_paise`, `tax_paise`, `total_paise`, `paid_paise`, and `outstanding_paise` are strictly integers (paise).
