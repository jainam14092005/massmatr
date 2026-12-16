import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// 1. profiles
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').notNull().unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    avatarUrl: text('avatar_url'),
    preferredLanguage: text('preferred_language').notNull().default('en'),
    platformRole: text('platform_role').notNull().default('user'), // 'super_admin' | 'user'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [uniqueIndex('profiles_email_idx').on(table.email)],
);

// 2. messes (Multi-tenant business root)
export const messes = pgTable(
  'messes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerProfileId: uuid('owner_profile_id')
      .references(() => profiles.id)
      .notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    businessType: text('business_type').notNull(), // college_mess | hostel_pg | tiffin_service | corporate_cafeteria | industrial_canteen
    city: text('city').notNull(),
    state: text('state').notNull(),
    gstin: text('gstin'),
    approvalStatus: text('approval_status').notNull().default('pending'), // pending | approved | suspended
    pausePolicyDays: integer('pause_policy_days').notNull().default(7),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [index('messes_owner_idx').on(table.ownerProfileId)],
);

// 3. branches
export const branches = pgTable(
  'branches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    address: text('address').notNull(),
    city: text('city').notNull(),
    phone: text('phone').notNull(),
    breakfastWindow: text('breakfast_window').notNull().default('07:30-09:30'),
    lunchWindow: text('lunch_window').notNull().default('12:00-14:30'),
    snacksWindow: text('snacks_window').notNull().default('16:30-18:00'),
    dinnerWindow: text('dinner_window').notNull().default('19:30-21:45'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [
    index('branches_mess_idx').on(table.messId),
    uniqueIndex('branches_mess_code_idx').on(table.messId, table.code),
  ],
);

// 4. mess_members (Tenant-scoped RBAC)
export const messMembers = pgTable(
  'mess_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id').references(() => branches.id),
    profileId: uuid('profile_id')
      .references(() => profiles.id)
      .notNull(),
    role: text('role').notNull(), // 'mess_owner' | 'branch_manager' | 'staff' | 'customer'
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('mess_members_unique_role_idx').on(
      table.messId,
      table.profileId,
      table.role,
    ),
    index('mess_members_profile_idx').on(table.profileId),
  ],
);

// 5. customers
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    profileId: uuid('profile_id').references(() => profiles.id),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    roomOrEmpCode: text('room_or_emp_code'),
    dietaryPreference: text('dietary_preference').notNull().default('veg'), // veg | jain | non_veg
    status: text('status').notNull().default('active'), // active | inactive
    outstandingPaise: integer('outstanding_paise').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [
    index('customers_mess_branch_idx').on(table.messId, table.branchId),
    index('customers_profile_idx').on(table.profileId),
  ],
);

// 6. staff
export const staff = pgTable(
  'staff',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    profileId: uuid('profile_id').references(() => profiles.id),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    email: text('email').notNull(),
    designation: text('designation').notNull(),
    role: text('role').notNull().default('staff'), // branch_manager | staff
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [index('staff_mess_branch_idx').on(table.messId, table.branchId)],
);

// 7. menu_items
export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    name: text('name').notNull(),
    description: text('description'),
    category: text('category').notNull(), // Main Course, Breads, Rice, Sides, Beverages, Breakfast
    dietaryType: text('dietary_type').notNull().default('veg'),
    calories: integer('calories'),
    imageUrl: text('image_url'),
    isAvailable: boolean('is_available').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => [index('menu_items_mess_idx').on(table.messId)],
);

// 8. daily_menus
export const dailyMenus = pgTable(
  'daily_menus',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    menuDate: text('menu_date').notNull(), // YYYY-MM-DD (IST)
    mealType: text('meal_type').notNull(), // breakfast | lunch | snacks | dinner
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    notes: text('notes'),
    isPublished: boolean('is_published').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('daily_menus_branch_date_meal_idx').on(
      table.branchId,
      table.menuDate,
      table.mealType,
    ),
    index('daily_menus_mess_date_idx').on(table.messId, table.menuDate),
  ],
);

// 9. daily_menu_items
export const dailyMenuItems = pgTable(
  'daily_menu_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dailyMenuId: uuid('daily_menu_id')
      .references(() => dailyMenus.id, { onDelete: 'cascade' })
      .notNull(),
    menuItemId: uuid('menu_item_id')
      .references(() => menuItems.id)
      .notNull(),
    servingOrder: integer('serving_order').notNull().default(1),
    isSpecial: boolean('is_special').notNull().default(false),
  },
  (table) => [index('daily_menu_items_menu_idx').on(table.dailyMenuId)],
);

// 10. subscription_plans
export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id').references(() => branches.id),
    name: text('name').notNull(),
    description: text('description'),
    cadence: text('cadence').notNull(), // daily | weekly | monthly | custom
    durationDays: integer('duration_days').notNull(),
    pricePaise: integer('price_paise').notNull(),
    mealAllowance: integer('meal_allowance').notNull(),
    includedMeals: jsonb('included_meals').$type<string[]>().notNull(),
    maxPauseDays: integer('max_pause_days').notNull().default(5),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('sub_plans_mess_idx').on(table.messId)],
);

// 11. subscriptions
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    planId: uuid('plan_id')
      .references(() => subscriptionPlans.id)
      .notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    pricePaise: integer('price_paise').notNull(),
    status: text('status').notNull().default('pending'), // pending | active | paused | expired | cancelled
    mealAllowance: integer('meal_allowance').notNull(),
    autoRenew: boolean('auto_renew').notNull().default(false),
    pausedAt: timestamp('paused_at'),
    pauseDaysUsed: integer('pause_days_used').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('subscriptions_mess_status_idx').on(table.messId, table.status),
    index('subscriptions_customer_idx').on(table.customerId),
  ],
);

// 12. meal_credits
export const mealCredits = pgTable(
  'meal_credits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    subscriptionId: uuid('subscription_id')
      .references(() => subscriptions.id)
      .notNull()
      .unique(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    totalCredits: integer('total_credits').notNull(),
    usedCredits: integer('used_credits').notNull().default(0),
    remainingCredits: integer('remaining_credits').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('meal_credits_customer_idx').on(table.customerId)],
);

// 14. qr_passes (defined before meal_attendance so FK resolves cleanly)
export const qrPasses = pgTable(
  'qr_passes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    subscriptionId: uuid('subscription_id')
      .references(() => subscriptions.id)
      .notNull(),
    mealType: text('meal_type').notNull(),
    nonce: text('nonce').notNull().unique(),
    signature: text('signature').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('qr_passes_sub_idx').on(table.subscriptionId)],
);

// 13. meal_attendance
export const mealAttendance = pgTable(
  'meal_attendance',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    subscriptionId: uuid('subscription_id')
      .references(() => subscriptions.id)
      .notNull(),
    attendanceDate: text('attendance_date').notNull(), // YYYY-MM-DD (IST)
    mealType: text('meal_type').notNull(),
    verificationMethod: text('verification_method').notNull(), // qr | manual
    verifiedByProfileId: uuid('verified_by_profile_id').references(() => profiles.id),
    qrPassId: uuid('qr_pass_id').references(() => qrPasses.id),
    creditsDeducted: integer('credits_deducted').notNull().default(1),
    checkedInAt: timestamp('checked_in_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('meal_attendance_no_dup_idx').on(
      table.subscriptionId,
      table.attendanceDate,
      table.mealType,
    ),
    index('meal_attendance_mess_date_idx').on(table.messId, table.attendanceDate),
  ],
);

// 15. invoices
export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    customerId: uuid('customer_id')
      .references(() => customers.id)
      .notNull(),
    subscriptionId: uuid('subscription_id').references(() => subscriptions.id),
    invoiceNumber: text('invoice_number').notNull().unique(),
    subtotalPaise: integer('subtotal_paise').notNull(),
    taxPaise: integer('tax_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull(),
    paidPaise: integer('paid_paise').notNull().default(0),
    status: text('status').notNull().default('issued'), // issued | paid | partially_paid | overdue | refunded
    dueDate: text('due_date').notNull(),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('invoices_mess_idx').on(table.messId)],
);

// 21. saas_plans (defined before mess_subscriptions)
export const saasPlans = pgTable('saas_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  billingCycle: text('billing_cycle').notNull(), // monthly | annual
  pricePaise: integer('price_paise').notNull(),
  maxBranches: integer('max_branches').notNull(),
  maxCustomers: integer('max_customers').notNull(),
  features: jsonb('features').$type<string[]>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 22. mess_subscriptions (Owner SaaS billing)
export const messSubscriptions = pgTable(
  'mess_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    saasPlanId: uuid('saas_plan_id')
      .references(() => saasPlans.id)
      .notNull(),
    status: text('status').notNull().default('active'), // trial | active | past_due | cancelled
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    pricePaise: integer('price_paise').notNull(),
    autoRenew: boolean('auto_renew').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('mess_subscriptions_mess_idx').on(table.messId)],
);

// 16. payments
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id').references(() => messes.id),
    customerId: uuid('customer_id').references(() => customers.id),
    invoiceId: uuid('invoice_id').references(() => invoices.id),
    messSubscriptionId: uuid('mess_subscription_id').references(
      () => messSubscriptions.id,
    ),
    paymentScope: text('payment_scope').notNull(), // customer_meal | saas_billing
    gateway: text('gateway').notNull().default('razorpay'), // razorpay | cash | upi_manual
    razorpayOrderId: text('razorpay_order_id'),
    razorpayPaymentId: text('razorpay_payment_id'),
    razorpaySignature: text('razorpay_signature'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    amountPaise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    status: text('status').notNull().default('created'), // created | authorized | captured | failed | refunded
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('payments_mess_scope_idx').on(table.messId, table.paymentScope),
    index('payments_razorpay_order_idx').on(table.razorpayOrderId),
  ],
);

// 17. expenses
export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id')
      .references(() => branches.id)
      .notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    vendorName: text('vendor_name'),
    amountPaise: integer('amount_paise').notNull(),
    expenseDate: text('expense_date').notNull(),
    recordedByProfileId: uuid('recorded_by_profile_id').references(() => profiles.id),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('expenses_mess_date_idx').on(table.messId, table.expenseDate)],
);

// 18. notifications
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id').references(() => messes.id),
    profileId: uuid('profile_id')
      .references(() => profiles.id)
      .notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    category: text('category').notNull().default('general'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_profile_idx').on(table.profileId)],
);

// 19. announcements
export const announcements = pgTable(
  'announcements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id')
      .references(() => messes.id)
      .notNull(),
    branchId: uuid('branch_id').references(() => branches.id),
    title: text('title').notNull(),
    message: text('message').notNull(),
    createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id),
    isPinned: boolean('is_pinned').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('announcements_mess_idx').on(table.messId)],
);

// 20. support_tickets
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id').references(() => messes.id),
    profileId: uuid('profile_id')
      .references(() => profiles.id)
      .notNull(),
    subject: text('subject').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(),
    priority: text('priority').notNull().default('medium'),
    status: text('status').notNull().default('open'),
    resolutionNotes: text('resolution_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('support_tickets_status_idx').on(table.status)],
);

// 23. audit_logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    messId: uuid('mess_id').references(() => messes.id),
    actorProfileId: uuid('actor_profile_id').references(() => profiles.id),
    actorEmail: text('actor_email'),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_created_idx').on(table.createdAt)],
);

export const messesRelations = relations(messes, ({ one, many }) => ({
  owner: one(profiles, {
    fields: [messes.ownerProfileId],
    references: [profiles.id],
  }),
  branches: many(branches),
  members: many(messMembers),
}));

export const branchesRelations = relations(branches, ({ one }) => ({
  mess: one(messes, {
    fields: [branches.messId],
    references: [messes.id],
  }),
}));
