import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import * as dotenv from 'dotenv';
import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  announcements,
  auditLogs,
  branches,
  customers,
  dailyMenuItems,
  dailyMenus,
  expenses,
  invoices,
  mealAttendance,
  mealCredits,
  menuItems,
  messMembers,
  messSubscriptions,
  messes,
  notifications,
  payments,
  profiles,
  qrPasses,
  saasPlans,
  staff,
  subscriptionPlans,
  subscriptions,
  supportTickets,
} from './src/db/schema.ts';
import {
  ensureBaseCatalogSeeded,
  provisionPilotSandboxForProfile,
} from './src/db/seed.ts';
import { signQrToken, verifyQrToken } from './src/lib/qr-crypto.ts';
import {
  requireAuth,
  requireMessRole,
  requireSuperAdmin,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  addDaysIST,
  getTodayIST,
  rupeesToPaise,
} from './packages/shared-utils/index.ts';
import {
  createBranchSchema,
  createCustomerSchema,
  createExpenseSchema,
  createMenuItemSchema,
  createMessSchema,
  createStaffSchema,
  createSubscriptionPlanSchema,
  createSupportTicketSchema,
  issueQrPassSchema,
  manualAttendanceSchema,
  subscribePlanSchema,
  updateProfileSchema,
  upsertDailyMenuSchema,
  verifyQrPassSchema,
} from './packages/shared-validation/index.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env['PORT'] || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Health check (does not probe DB on startup)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'messmate-api', timezone: 'Asia/Kolkata' });
});

// ============================================================================
// PUBLIC CATALOG (Read-only approved messes, branches, plans, published menus)
// ============================================================================
app.get('/api/public/catalog', async (_req, res) => {
  try {
    await ensureBaseCatalogSeeded();
    const today = getTodayIST();

    const approvedMesses = await db
      .select({
        id: messes.id,
        name: messes.name,
        slug: messes.slug,
        businessType: messes.businessType,
        city: messes.city,
        state: messes.state,
        approvalStatus: messes.approvalStatus,
      })
      .from(messes)
      .where(and(eq(messes.approvalStatus, 'approved'), isNull(messes.deletedAt)));

    const messIds = approvedMesses.map((m) => m.id);
    const branchRows =
      messIds.length > 0
        ? await db
            .select({
              id: branches.id,
              messId: branches.messId,
              name: branches.name,
              code: branches.code,
              address: branches.address,
              city: branches.city,
              breakfastWindow: branches.breakfastWindow,
              lunchWindow: branches.lunchWindow,
              snacksWindow: branches.snacksWindow,
              dinnerWindow: branches.dinnerWindow,
            })
            .from(branches)
            .where(and(inArray(branches.messId, messIds), eq(branches.isActive, true)))
        : [];

    const planRows =
      messIds.length > 0
        ? await db
            .select()
            .from(subscriptionPlans)
            .where(
              and(
                inArray(subscriptionPlans.messId, messIds),
                eq(subscriptionPlans.isActive, true),
              ),
            )
        : [];

    const todaysMenus =
      messIds.length > 0
        ? await db
            .select()
            .from(dailyMenus)
            .where(
              and(
                inArray(dailyMenus.messId, messIds),
                eq(dailyMenus.menuDate, today),
                eq(dailyMenus.isPublished, true),
              ),
            )
        : [];

    const menuIds = todaysMenus.map((m) => m.id);
    const menuItemsJoin =
      menuIds.length > 0
        ? await db
            .select({
              dailyMenuId: dailyMenuItems.dailyMenuId,
              isSpecial: dailyMenuItems.isSpecial,
              servingOrder: dailyMenuItems.servingOrder,
              itemId: menuItems.id,
              name: menuItems.name,
              description: menuItems.description,
              category: menuItems.category,
              dietaryType: menuItems.dietaryType,
              calories: menuItems.calories,
              imageUrl: menuItems.imageUrl,
            })
            .from(dailyMenuItems)
            .innerJoin(menuItems, eq(dailyMenuItems.menuItemId, menuItems.id))
            .where(inArray(dailyMenuItems.dailyMenuId, menuIds))
        : [];

    res.json({
      todayIST: today,
      messes: approvedMesses,
      branches: branchRows,
      plans: planRows,
      todaysMenus: todaysMenus.map((m) => ({
        ...m,
        items: menuItemsJoin
          .filter((i) => i.dailyMenuId === m.id)
          .sort((a, b) => a.servingOrder - b.servingOrder),
      })),
    });
  } catch (error) {
    console.error('Public catalog load failed:', error);
    res.status(500).json({ error: 'Unable to load mess catalog right now.' });
  }
});

// ============================================================================
// AUTH SESSION, PROFILE & PILOT SANDBOX PROVISIONING
// ============================================================================
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureBaseCatalogSeeded();
    const profile = req.profile!;

    const memberships = await db
      .select({
        id: messMembers.id,
        messId: messMembers.messId,
        messName: messes.name,
        messCity: messes.city,
        approvalStatus: messes.approvalStatus,
        branchId: messMembers.branchId,
        branchName: branches.name,
        role: messMembers.role,
      })
      .from(messMembers)
      .innerJoin(messes, eq(messMembers.messId, messes.id))
      .leftJoin(branches, eq(messMembers.branchId, branches.id))
      .where(
        and(eq(messMembers.profileId, profile.id), eq(messMembers.isActive, true)),
      );

    const userNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.profileId, profile.id))
      .orderBy(desc(notifications.createdAt))
      .limit(12);

    res.json({
      profile,
      memberships,
      notifications: userNotifications,
    });
  } catch (error) {
    console.error('Session load failed:', error);
    res.status(500).json({ error: 'Unable to load account session.' });
  }
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid profile fields',
    });
    return;
  }

  try {
    const [updated] = await db
      .update(profiles)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        preferredLanguage: parsed.data.preferredLanguage,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.profile!.id))
      .returning({
        id: profiles.id,
        firebaseUid: profiles.firebaseUid,
        fullName: profiles.fullName,
        email: profiles.email,
        phone: profiles.phone,
        preferredLanguage: profiles.preferredLanguage,
        platformRole: profiles.platformRole,
      });

    res.json({ profile: updated });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

app.post('/api/auth/pilot-sandbox', requireAuth, async (req: AuthRequest, res) => {
  try {
    const p = req.profile!;
    await provisionPilotSandboxForProfile(p.id, p.fullName, p.email);
    res.json({ ok: true });
  } catch (error) {
    console.error('Pilot sandbox activation failed:', error);
    res.status(500).json({ error: 'Failed to activate pilot workspace.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.profileId, req.profile!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Notification mark read failed:', error);
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

// ============================================================================
// CUSTOMER PORTAL ENDPOINTS
// ============================================================================
app.get('/api/customer/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureBaseCatalogSeeded();
    const profile = req.profile!;
    const today = getTodayIST();

    const customerRecords = await db
      .select({
        id: customers.id,
        messId: customers.messId,
        messName: messes.name,
        branchId: customers.branchId,
        branchName: branches.name,
        fullName: customers.fullName,
        phone: customers.phone,
        roomOrEmpCode: customers.roomOrEmpCode,
        dietaryPreference: customers.dietaryPreference,
        outstandingPaise: customers.outstandingPaise,
      })
      .from(customers)
      .innerJoin(messes, eq(customers.messId, messes.id))
      .innerJoin(branches, eq(customers.branchId, branches.id))
      .where(and(eq(customers.profileId, profile.id), isNull(customers.deletedAt)));

    const customerIds = customerRecords.map((c) => c.id);
    const branchIds = customerRecords.map((c) => c.branchId);
    const messIds = customerRecords.map((c) => c.messId);

    const subs =
      customerIds.length > 0
        ? await db
            .select({
              id: subscriptions.id,
              messId: subscriptions.messId,
              branchId: subscriptions.branchId,
              customerId: subscriptions.customerId,
              planId: subscriptions.planId,
              planName: subscriptionPlans.name,
              cadence: subscriptionPlans.cadence,
              includedMeals: subscriptionPlans.includedMeals,
              maxPauseDays: subscriptionPlans.maxPauseDays,
              startDate: subscriptions.startDate,
              endDate: subscriptions.endDate,
              pricePaise: subscriptions.pricePaise,
              status: subscriptions.status,
              mealAllowance: subscriptions.mealAllowance,
              pauseDaysUsed: subscriptions.pauseDaysUsed,
              totalCredits: mealCredits.totalCredits,
              usedCredits: mealCredits.usedCredits,
              remainingCredits: mealCredits.remainingCredits,
            })
            .from(subscriptions)
            .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
            .leftJoin(mealCredits, eq(mealCredits.subscriptionId, subscriptions.id))
            .where(inArray(subscriptions.customerId, customerIds))
            .orderBy(desc(subscriptions.createdAt))
        : [];

    const attendanceHistory =
      customerIds.length > 0
        ? await db
            .select({
              id: mealAttendance.id,
              attendanceDate: mealAttendance.attendanceDate,
              mealType: mealAttendance.mealType,
              verificationMethod: mealAttendance.verificationMethod,
              creditsDeducted: mealAttendance.creditsDeducted,
              checkedInAt: mealAttendance.checkedInAt,
              branchName: branches.name,
            })
            .from(mealAttendance)
            .innerJoin(branches, eq(mealAttendance.branchId, branches.id))
            .where(inArray(mealAttendance.customerId, customerIds))
            .orderBy(desc(mealAttendance.checkedInAt))
            .limit(40)
        : [];

    const customerInvoices =
      customerIds.length > 0
        ? await db
            .select()
            .from(invoices)
            .where(inArray(invoices.customerId, customerIds))
            .orderBy(desc(invoices.createdAt))
            .limit(30)
        : [];

    const customerPayments =
      customerIds.length > 0
        ? await db
            .select()
            .from(payments)
            .where(inArray(payments.customerId, customerIds))
            .orderBy(desc(payments.createdAt))
            .limit(30)
        : [];

    const weeklyDates = [today, addDaysIST(today, 1), addDaysIST(today, 2)];
    const branchMenus =
      branchIds.length > 0
        ? await db
            .select()
            .from(dailyMenus)
            .where(
              and(
                inArray(dailyMenus.branchId, branchIds),
                inArray(dailyMenus.menuDate, weeklyDates),
                eq(dailyMenus.isPublished, true),
              ),
            )
        : [];

    const menuIds = branchMenus.map((m) => m.id);
    const menuItemsJoin =
      menuIds.length > 0
        ? await db
            .select({
              dailyMenuId: dailyMenuItems.dailyMenuId,
              isSpecial: dailyMenuItems.isSpecial,
              servingOrder: dailyMenuItems.servingOrder,
              name: menuItems.name,
              description: menuItems.description,
              category: menuItems.category,
              dietaryType: menuItems.dietaryType,
              calories: menuItems.calories,
              imageUrl: menuItems.imageUrl,
            })
            .from(dailyMenuItems)
            .innerJoin(menuItems, eq(dailyMenuItems.menuItemId, menuItems.id))
            .where(inArray(dailyMenuItems.dailyMenuId, menuIds))
        : [];

    const messAnnouncements =
      messIds.length > 0
        ? await db
            .select()
            .from(announcements)
            .where(inArray(announcements.messId, messIds))
            .orderBy(desc(announcements.createdAt))
            .limit(5)
        : [];

    const myTickets = await db
      .select()
      .from(supportTickets)
      .where(eq(supportTickets.profileId, profile.id))
      .orderBy(desc(supportTickets.createdAt))
      .limit(10);

    res.json({
      todayIST: today,
      customerProfiles: customerRecords,
      subscriptions: subs,
      attendanceHistory,
      invoices: customerInvoices,
      payments: customerPayments,
      announcements: messAnnouncements,
      tickets: myTickets,
      menus: branchMenus.map((m) => ({
        ...m,
        items: menuItemsJoin
          .filter((i) => i.dailyMenuId === m.id)
          .sort((a, b) => a.servingOrder - b.servingOrder),
      })),
    });
  } catch (error) {
    console.error('Customer dashboard error:', error);
    res.status(500).json({ error: 'Unable to load customer dashboard.' });
  }
});

app.post('/api/customer/subscribe', requireAuth, async (req: AuthRequest, res) => {
  const parsed = subscribePlanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid subscription request',
    });
    return;
  }

  try {
    const profile = req.profile!;
    const { messId, branchId, planId, startDate, paymentMethod } = parsed.data;
    const effectiveStart = startDate || getTodayIST();

    const result = await db.transaction(async (tx) => {
      // Server-side authoritative plan lookup (never trust client prices)
      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(
          and(
            eq(subscriptionPlans.id, planId),
            eq(subscriptionPlans.messId, messId),
            eq(subscriptionPlans.isActive, true),
          ),
        )
        .limit(1);

      if (!plan) {
        throw Object.assign(new Error('Selected meal plan not found or inactive'), {
          status: 404,
        });
      }

      const [branch] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.id, branchId), eq(branches.messId, messId)))
        .limit(1);

      if (!branch) {
        throw Object.assign(new Error('Selected branch does not belong to this mess'), {
          status: 400,
        });
      }

      // Ensure customer membership & customer record exist for this profile + mess
      await tx
        .insert(messMembers)
        .values({
          messId,
          branchId,
          profileId: profile.id,
          role: 'customer',
          isActive: true,
        })
        .onConflictDoUpdate({
          target: [messMembers.messId, messMembers.profileId, messMembers.role],
          set: { isActive: true, branchId, updatedAt: new Date() },
        });

      const existingCustomers = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.messId, messId), eq(customers.profileId, profile.id)))
        .limit(1);

      let customerRecord = existingCustomers[0];
      if (!customerRecord) {
        const [createdCust] = await tx
          .insert(customers)
          .values({
            messId,
            branchId,
            profileId: profile.id,
            fullName: profile.fullName,
            phone: profile.phone || '+919800000000',
            email: profile.email,
            dietaryPreference: 'veg',
            status: 'active',
          })
          .returning();
        customerRecord = createdCust;
      }

      const endDate = addDaysIST(effectiveStart, plan.durationDays);
      const isInstantPaid = paymentMethod === 'razorpay_test';

      const [createdSub] = await tx
        .insert(subscriptions)
        .values({
          messId,
          branchId,
          customerId: customerRecord.id,
          planId: plan.id,
          startDate: effectiveStart,
          endDate,
          pricePaise: plan.pricePaise,
          status: isInstantPaid ? 'active' : 'pending',
          mealAllowance: plan.mealAllowance,
        })
        .returning();

      await tx.insert(mealCredits).values({
        messId,
        subscriptionId: createdSub.id,
        customerId: customerRecord.id,
        totalCredits: plan.mealAllowance,
        usedCredits: 0,
        remainingCredits: plan.mealAllowance,
      });

      const invoiceNumber = `INV-${effectiveStart.replaceAll('-', '')}-${Math.floor(
        1000 + Math.random() * 9000,
      )}`;
      const [inv] = await tx
        .insert(invoices)
        .values({
          messId,
          branchId,
          customerId: customerRecord.id,
          subscriptionId: createdSub.id,
          invoiceNumber,
          subtotalPaise: plan.pricePaise,
          taxPaise: 0,
          totalPaise: plan.pricePaise,
          paidPaise: isInstantPaid ? plan.pricePaise : 0,
          status: isInstantPaid ? 'paid' : 'issued',
          dueDate: effectiveStart,
        })
        .returning();

      if (isInstantPaid) {
        await tx.insert(payments).values({
          messId,
          customerId: customerRecord.id,
          invoiceId: inv.id,
          paymentScope: 'customer_meal',
          gateway: 'razorpay',
          razorpayOrderId: `order_mm_${crypto.randomBytes(6).toString('hex')}`,
          razorpayPaymentId: `pay_mm_${crypto.randomBytes(6).toString('hex')}`,
          idempotencyKey: `sub_pay_${createdSub.id}`,
          amountPaise: plan.pricePaise,
          status: 'captured',
        });
      } else {
        await tx
          .update(customers)
          .set({
            outstandingPaise: sql`${customers.outstandingPaise} + ${plan.pricePaise}`,
          })
          .where(eq(customers.id, customerRecord.id));
      }

      await tx.insert(auditLogs).values({
        messId,
        actorProfileId: profile.id,
        actorEmail: profile.email,
        actorRole: 'customer',
        action: 'SUBSCRIPTION_CREATED',
        entityType: 'subscription',
        entityId: createdSub.id,
        metadata: { planName: plan.name, pricePaise: plan.pricePaise },
      });

      return { subscription: createdSub, invoice: inv };
    });

    res.status(201).json(result);
  } catch (error: unknown) {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status: number }).status)
        : 500;
    const message =
      status < 500 && error instanceof Error
        ? error.message
        : 'Unable to activate subscription.';
    console.error('Subscribe error:', error);
    res.status(status).json({ error: message });
  }
});

app.post(
  '/api/customer/subscriptions/:subId/toggle-pause',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const subId = req.params['subId'] as string;
      const profile = req.profile!;

      const [sub] = await db
        .select({
          id: subscriptions.id,
          status: subscriptions.status,
          messId: subscriptions.messId,
          customerId: subscriptions.customerId,
          pauseDaysUsed: subscriptions.pauseDaysUsed,
          maxPauseDays: subscriptionPlans.maxPauseDays,
          ownerProfileId: customers.profileId,
        })
        .from(subscriptions)
        .innerJoin(customers, eq(subscriptions.customerId, customers.id))
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .where(eq(subscriptions.id, subId))
        .limit(1);

      if (!sub || sub.ownerProfileId !== profile.id) {
        res.status(404).json({ error: 'Subscription not found for your account.' });
        return;
      }

      if (sub.status === 'active') {
        if (sub.pauseDaysUsed >= sub.maxPauseDays) {
          res.status(400).json({
            error: `Pause limit reached (${sub.maxPauseDays} days max for this plan).`,
          });
          return;
        }
        const [updated] = await db
          .update(subscriptions)
          .set({ status: 'paused', pausedAt: new Date(), updatedAt: new Date() })
          .where(eq(subscriptions.id, sub.id))
          .returning();
        res.json({ subscription: updated });
        return;
      }

      if (sub.status === 'paused') {
        const [updated] = await db
          .update(subscriptions)
          .set({
            status: 'active',
            pausedAt: null,
            pauseDaysUsed: sub.pauseDaysUsed + 1,
            updatedAt: new Date(),
          })
          .where(eq(subscriptions.id, sub.id))
          .returning();
        res.json({ subscription: updated });
        return;
      }

      res.status(400).json({ error: 'Only active or paused subscriptions can be toggled.' });
    } catch (error) {
      console.error('Toggle pause error:', error);
      res.status(500).json({ error: 'Unable to update subscription status.' });
    }
  },
);

app.post(
  '/api/customer/invoices/:invoiceId/pay',
  requireAuth,
  async (req: AuthRequest, res) => {
    try {
      const invoiceId = req.params['invoiceId'] as string;
      const profile = req.profile!;

      const result = await db.transaction(async (tx) => {
        const [inv] = await tx
          .select({
            id: invoices.id,
            messId: invoices.messId,
            customerId: invoices.customerId,
            subscriptionId: invoices.subscriptionId,
            totalPaise: invoices.totalPaise,
            paidPaise: invoices.paidPaise,
            status: invoices.status,
            ownerProfileId: customers.profileId,
          })
          .from(invoices)
          .innerJoin(customers, eq(invoices.customerId, customers.id))
          .where(eq(invoices.id, invoiceId))
          .limit(1);

        if (!inv || inv.ownerProfileId !== profile.id) {
          throw Object.assign(new Error('Invoice not found.'), { status: 404 });
        }
        if (inv.status === 'paid') {
          throw Object.assign(new Error('Invoice is already paid.'), { status: 400 });
        }

        const duePaise = inv.totalPaise - inv.paidPaise;
        await tx.insert(payments).values({
          messId: inv.messId,
          customerId: inv.customerId,
          invoiceId: inv.id,
          paymentScope: 'customer_meal',
          gateway: 'razorpay',
          razorpayOrderId: `order_inv_${crypto.randomBytes(6).toString('hex')}`,
          razorpayPaymentId: `pay_inv_${crypto.randomBytes(6).toString('hex')}`,
          idempotencyKey: `inv_pay_${inv.id}_${Date.now()}`,
          amountPaise: duePaise,
          status: 'captured',
        });

        const [updatedInvoice] = await tx
          .update(invoices)
          .set({ paidPaise: inv.totalPaise, status: 'paid' })
          .where(eq(invoices.id, inv.id))
          .returning();

        if (inv.subscriptionId) {
          await tx
            .update(subscriptions)
            .set({ status: 'active', updatedAt: new Date() })
            .where(
              and(
                eq(subscriptions.id, inv.subscriptionId),
                eq(subscriptions.status, 'pending'),
              ),
            );
        }

        await tx
          .update(customers)
          .set({
            outstandingPaise: sql`GREATEST(0, ${customers.outstandingPaise} - ${duePaise})`,
          })
          .where(eq(customers.id, inv.customerId));

        return updatedInvoice;
      });

      res.json({ invoice: result });
    } catch (error: unknown) {
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status: number }).status)
          : 500;
      const message =
        status < 500 && error instanceof Error ? error.message : 'Payment failed.';
      console.error('Invoice pay error:', error);
      res.status(status).json({ error: message });
    }
  },
);

// ============================================================================
// SIGNED QR PASS & ATOMIC ATTENDANCE ENGINE
// ============================================================================
app.post('/api/customer/qr-pass', requireAuth, async (req: AuthRequest, res) => {
  const parsed = issueQrPassSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid QR pass request.' });
    return;
  }

  try {
    const profile = req.profile!;
    const { subscriptionId, mealType } = parsed.data;

    const [sub] = await db
      .select({
        id: subscriptions.id,
        messId: subscriptions.messId,
        branchId: subscriptions.branchId,
        customerId: subscriptions.customerId,
        status: subscriptions.status,
        includedMeals: subscriptionPlans.includedMeals,
        remainingCredits: mealCredits.remainingCredits,
        ownerProfileId: customers.profileId,
      })
      .from(subscriptions)
      .innerJoin(customers, eq(subscriptions.customerId, customers.id))
      .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
      .innerJoin(mealCredits, eq(mealCredits.subscriptionId, subscriptions.id))
      .where(eq(subscriptions.id, subscriptionId))
      .limit(1);

    if (!sub || sub.ownerProfileId !== profile.id) {
      res.status(404).json({ error: 'Active subscription not found.' });
      return;
    }
    if (sub.status !== 'active') {
      res.status(400).json({ error: `Subscription is ${sub.status}.` });
      return;
    }
    if (!sub.includedMeals.includes(mealType)) {
      res.status(400).json({
        error: `Your meal plan does not include ${mealType}.`,
      });
      return;
    }
    if (sub.remainingCredits <= 0) {
      res.status(400).json({ error: 'No meal credits remaining on this plan.' });
      return;
    }

    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 120 * 1000); // 120-second short-lived token
    const passId = crypto.randomUUID();

    const { payload, signature } = signQrToken({
      passId,
      messId: sub.messId,
      branchId: sub.branchId,
      customerId: sub.customerId,
      subscriptionId: sub.id,
      mealType,
      nonce,
      exp: expiresAt.getTime(),
    });

    await db.insert(qrPasses).values({
      id: passId,
      messId: sub.messId,
      branchId: sub.branchId,
      customerId: sub.customerId,
      subscriptionId: sub.id,
      mealType,
      nonce,
      signature,
      expiresAt,
    });

    res.json({
      passId,
      qrPayload: payload,
      mealType,
      expiresAt: expiresAt.toISOString(),
      remainingCredits: sub.remainingCredits,
    });
  } catch (error) {
    console.error('QR issuance error:', error);
    res.status(500).json({ error: 'Unable to generate QR meal pass.' });
  }
});

app.post('/api/attendance/verify-qr', requireAuth, async (req: AuthRequest, res) => {
  const parsed = verifyQrPassSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid QR verification payload.' });
    return;
  }

  const verification = verifyQrToken(parsed.data.qrPayload);
  if (!verification.valid || !verification.claims) {
    res.status(400).json({ error: verification.reason || 'Invalid QR token.' });
    return;
  }

  const claims = verification.claims;
  const profile = req.profile!;
  const todayIST = getTodayIST();

  try {
    // Verify staff/owner authorization for this mess tenant
    const memberships = await db
      .select()
      .from(messMembers)
      .where(
        and(
          eq(messMembers.messId, claims.messId),
          eq(messMembers.profileId, profile.id),
          eq(messMembers.isActive, true),
        ),
      );

    const isAuthorizedVerifier = memberships.some((m) =>
      ['mess_owner', 'branch_manager', 'staff'].includes(m.role),
    );
    if (!isAuthorizedVerifier) {
      res.status(403).json({
        error: 'Forbidden: Staff or owner access for this mess is required to scan QR.',
      });
      return;
    }

    if (claims.branchId !== parsed.data.branchId) {
      res.status(403).json({
        error: 'Branch mismatch: This QR pass belongs to a different mess branch.',
      });
      return;
    }

    const result = await db.transaction(async (tx) => {
      // Lock QR pass row to block concurrent replay
      const [passRow] = await tx
        .select()
        .from(qrPasses)
        .where(eq(qrPasses.id, claims.passId))
        .for('update');

      if (!passRow || passRow.nonce !== claims.nonce) {
        throw Object.assign(new Error('QR pass record not recognized.'), { status: 404 });
      }
      if (passRow.consumedAt) {
        throw Object.assign(new Error('Replay blocked: This QR pass was already scanned.'), {
          status: 409,
        });
      }
      if (new Date() > passRow.expiresAt) {
        throw Object.assign(new Error('QR pass expired. Ask customer to refresh.'), {
          status: 400,
        });
      }

      const [sub] = await tx
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, claims.subscriptionId))
        .limit(1);

      if (!sub || sub.status !== 'active') {
        throw Object.assign(new Error('Customer subscription is not active.'), {
          status: 400,
        });
      }

      // Lock meal_credits row for atomic decrement
      const [creditRow] = await tx
        .select()
        .from(mealCredits)
        .where(eq(mealCredits.subscriptionId, sub.id))
        .for('update');

      if (!creditRow || creditRow.remainingCredits <= 0) {
        throw Object.assign(new Error('Insufficient meal credits.'), { status: 400 });
      }

      // Check duplicate check-in for same subscription + date + mealType
      const existingCheckin = await tx
        .select({ id: mealAttendance.id })
        .from(mealAttendance)
        .where(
          and(
            eq(mealAttendance.subscriptionId, sub.id),
            eq(mealAttendance.attendanceDate, todayIST),
            eq(mealAttendance.mealType, claims.mealType),
          ),
        )
        .limit(1);

      if (existingCheckin.length > 0) {
        throw Object.assign(
          new Error(
            `Duplicate check-in prevented: ${claims.mealType} already verified today.`,
          ),
          { status: 409 },
        );
      }

      const [attendance] = await tx
        .insert(mealAttendance)
        .values({
          messId: claims.messId,
          branchId: claims.branchId,
          customerId: claims.customerId,
          subscriptionId: sub.id,
          attendanceDate: todayIST,
          mealType: claims.mealType,
          verificationMethod: 'qr',
          verifiedByProfileId: profile.id,
          qrPassId: passRow.id,
          creditsDeducted: 1,
        })
        .returning();

      const [updatedCredits] = await tx
        .update(mealCredits)
        .set({
          usedCredits: creditRow.usedCredits + 1,
          remainingCredits: creditRow.remainingCredits - 1,
          updatedAt: new Date(),
        })
        .where(eq(mealCredits.id, creditRow.id))
        .returning();

      await tx
        .update(qrPasses)
        .set({ consumedAt: new Date() })
        .where(eq(qrPasses.id, passRow.id));

      const [customer] = await tx
        .select({
          fullName: customers.fullName,
          roomOrEmpCode: customers.roomOrEmpCode,
          dietaryPreference: customers.dietaryPreference,
        })
        .from(customers)
        .where(eq(customers.id, claims.customerId))
        .limit(1);

      await tx.insert(auditLogs).values({
        messId: claims.messId,
        actorProfileId: profile.id,
        actorEmail: profile.email,
        actorRole: 'staff',
        action: 'QR_ATTENDANCE_VERIFIED',
        entityType: 'meal_attendance',
        entityId: attendance.id,
        metadata: { mealType: claims.mealType, customerId: claims.customerId },
      });

      return {
        attendance,
        remainingCredits: updatedCredits.remainingCredits,
        customer,
      };
    });

    res.json({ verified: true, ...result });
  } catch (error: unknown) {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status: number }).status)
        : 500;
    const message =
      status < 500 && error instanceof Error
        ? error.message
        : 'Unable to verify QR check-in.';
    console.error('QR verify error:', error);
    res.status(status).json({ error: message });
  }
});

app.post('/api/attendance/manual', requireAuth, async (req: AuthRequest, res) => {
  const parsed = manualAttendanceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid manual attendance payload.' });
    return;
  }

  try {
    const profile = req.profile!;
    const { branchId, customerId, subscriptionId, mealType, attendanceDate } =
      parsed.data;
    const dateIST = attendanceDate || getTodayIST();

    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.id, subscriptionId),
          eq(subscriptions.customerId, customerId),
          eq(subscriptions.branchId, branchId),
        ),
      )
      .limit(1);

    if (!sub || sub.status !== 'active') {
      res.status(400).json({ error: 'Active subscription not found for this branch.' });
      return;
    }

    const memberships = await db
      .select()
      .from(messMembers)
      .where(
        and(
          eq(messMembers.messId, sub.messId),
          eq(messMembers.profileId, profile.id),
          eq(messMembers.isActive, true),
        ),
      );
    if (
      !memberships.some((m) =>
        ['mess_owner', 'branch_manager', 'staff'].includes(m.role),
      )
    ) {
      res.status(403).json({ error: 'Forbidden: Staff role required.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [creditRow] = await tx
        .select()
        .from(mealCredits)
        .where(eq(mealCredits.subscriptionId, sub.id))
        .for('update');

      if (!creditRow || creditRow.remainingCredits <= 0) {
        throw Object.assign(new Error('Insufficient meal credits.'), { status: 400 });
      }

      const existing = await tx
        .select({ id: mealAttendance.id })
        .from(mealAttendance)
        .where(
          and(
            eq(mealAttendance.subscriptionId, sub.id),
            eq(mealAttendance.attendanceDate, dateIST),
            eq(mealAttendance.mealType, mealType),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        throw Object.assign(
          new Error(`Customer already checked in for ${mealType} on ${dateIST}.`),
          { status: 409 },
        );
      }

      const [attendance] = await tx
        .insert(mealAttendance)
        .values({
          messId: sub.messId,
          branchId,
          customerId,
          subscriptionId: sub.id,
          attendanceDate: dateIST,
          mealType,
          verificationMethod: 'manual',
          verifiedByProfileId: profile.id,
          creditsDeducted: 1,
        })
        .returning();

      const [updatedCredits] = await tx
        .update(mealCredits)
        .set({
          usedCredits: creditRow.usedCredits + 1,
          remainingCredits: creditRow.remainingCredits - 1,
          updatedAt: new Date(),
        })
        .where(eq(mealCredits.id, creditRow.id))
        .returning();

      return { attendance, remainingCredits: updatedCredits.remainingCredits };
    });

    res.status(201).json(result);
  } catch (error: unknown) {
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status: number }).status)
        : 500;
    const message =
      status < 500 && error instanceof Error ? error.message : 'Manual check-in failed.';
    console.error('Manual check-in error:', error);
    res.status(status).json({ error: message });
  }
});

// ============================================================================
// OWNER & BRANCH OPERATIONS ENDPOINTS
// ============================================================================
app.post('/api/owner/messes', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createMessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid business registration details',
    });
    return;
  }

  try {
    const profile = req.profile!;
    const data = parsed.data;
    const slug = `${data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${crypto.randomBytes(2).toString('hex')}`;

    const created = await db.transaction(async (tx) => {
      const [mess] = await tx
        .insert(messes)
        .values({
          ownerProfileId: profile.id,
          name: data.name,
          slug,
          businessType: data.businessType,
          city: data.city,
          state: data.state,
          gstin: data.gstin || null,
          approvalStatus: 'pending',
        })
        .returning();

      const [branch] = await tx
        .insert(branches)
        .values({
          messId: mess.id,
          name: data.branchName,
          code: 'MAIN-01',
          address: data.branchAddress,
          city: data.city,
          phone: data.branchPhone,
        })
        .returning();

      await tx.insert(messMembers).values({
        messId: mess.id,
        branchId: null,
        profileId: profile.id,
        role: 'mess_owner',
      });

      const [starter] = await tx.select().from(saasPlans).limit(1);
      if (starter) {
        const today = getTodayIST();
        await tx.insert(messSubscriptions).values({
          messId: mess.id,
          saasPlanId: starter.id,
          status: 'trial',
          startDate: today,
          endDate: addDaysIST(today, 14),
          pricePaise: starter.pricePaise,
        });
      }

      await tx.insert(auditLogs).values({
        messId: mess.id,
        actorProfileId: profile.id,
        actorEmail: profile.email,
        actorRole: 'mess_owner',
        action: 'MESS_REGISTERED',
        entityType: 'mess',
        entityId: mess.id,
      });

      return { mess, branch };
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Create mess error:', error);
    res.status(500).json({ error: 'Unable to register mess business.' });
  }
});

app.get(
  '/api/owner/messes/:messId/overview',
  requireAuth,
  requireMessRole(['mess_owner', 'branch_manager', 'staff']),
  async (req: AuthRequest, res) => {
    try {
      const messId = req.params['messId'] as string;
      const today = getTodayIST();

      const [mess] = await db
        .select()
        .from(messes)
        .where(eq(messes.id, messId))
        .limit(1);

      const messBranches = await db
        .select()
        .from(branches)
        .where(and(eq(branches.messId, messId), isNull(branches.deletedAt)));

      const messCustomers = await db
        .select()
        .from(customers)
        .where(and(eq(customers.messId, messId), isNull(customers.deletedAt)))
        .orderBy(desc(customers.createdAt));

      const messStaff = await db
        .select()
        .from(staff)
        .where(and(eq(staff.messId, messId), isNull(staff.deletedAt)));

      const messSubs = await db
        .select({
          id: subscriptions.id,
          customerId: subscriptions.customerId,
          customerName: customers.fullName,
          branchId: subscriptions.branchId,
          planId: subscriptions.planId,
          planName: subscriptionPlans.name,
          status: subscriptions.status,
          startDate: subscriptions.startDate,
          endDate: subscriptions.endDate,
          pricePaise: subscriptions.pricePaise,
          remainingCredits: mealCredits.remainingCredits,
          totalCredits: mealCredits.totalCredits,
        })
        .from(subscriptions)
        .innerJoin(customers, eq(subscriptions.customerId, customers.id))
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .leftJoin(mealCredits, eq(mealCredits.subscriptionId, subscriptions.id))
        .where(eq(subscriptions.messId, messId))
        .orderBy(desc(subscriptions.createdAt));

      const todayAttendance = await db
        .select({
          id: mealAttendance.id,
          customerName: customers.fullName,
          mealType: mealAttendance.mealType,
          verificationMethod: mealAttendance.verificationMethod,
          checkedInAt: mealAttendance.checkedInAt,
        })
        .from(mealAttendance)
        .innerJoin(customers, eq(mealAttendance.customerId, customers.id))
        .where(
          and(
            eq(mealAttendance.messId, messId),
            eq(mealAttendance.attendanceDate, today),
          ),
        )
        .orderBy(desc(mealAttendance.checkedInAt));

      const catalogItems = await db
        .select()
        .from(menuItems)
        .where(and(eq(menuItems.messId, messId), isNull(menuItems.deletedAt)));

      const menus = await db
        .select()
        .from(dailyMenus)
        .where(and(eq(dailyMenus.messId, messId), eq(dailyMenus.menuDate, today)));

      const menuIds = menus.map((m) => m.id);
      const menuLinks =
        menuIds.length > 0
          ? await db
              .select({
                dailyMenuId: dailyMenuItems.dailyMenuId,
                name: menuItems.name,
                category: menuItems.category,
                dietaryType: menuItems.dietaryType,
              })
              .from(dailyMenuItems)
              .innerJoin(menuItems, eq(dailyMenuItems.menuItemId, menuItems.id))
              .where(inArray(dailyMenuItems.dailyMenuId, menuIds))
          : [];

      const plans = await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.messId, messId));

      const messPayments = await db
        .select()
        .from(payments)
        .where(
          and(eq(payments.messId, messId), eq(payments.paymentScope, 'customer_meal')),
        )
        .orderBy(desc(payments.createdAt))
        .limit(25);

      const messExpenses = await db
        .select()
        .from(expenses)
        .where(eq(expenses.messId, messId))
        .orderBy(desc(expenses.expenseDate))
        .limit(30);

      const messInvoices = await db
        .select()
        .from(invoices)
        .where(eq(invoices.messId, messId))
        .orderBy(desc(invoices.createdAt))
        .limit(25);

      const revenuePaise = messPayments
        .filter((p) => p.status === 'captured')
        .reduce((acc, p) => acc + p.amountPaise, 0);

      const expensePaise = messExpenses.reduce((acc, e) => acc + e.amountPaise, 0);

      const outstandingPaise = messCustomers.reduce(
        (acc, c) => acc + c.outstandingPaise,
        0,
      );

      res.json({
        todayIST: today,
        role: req.tenantMembership!.role,
        mess,
        metrics: {
          totalCustomers: messCustomers.length,
          activeCustomers: messCustomers.filter((c) => c.status === 'active').length,
          activeSubscriptions: messSubs.filter((s) => s.status === 'active').length,
          todayAttendanceCount: todayAttendance.length,
          revenuePaise,
          expensePaise,
          outstandingPaise,
        },
        branches: messBranches,
        customers: messCustomers,
        staff: messStaff,
        subscriptions: messSubs,
        todayAttendance,
        menuItems: catalogItems,
        todaysMenus: menus.map((m) => ({
          ...m,
          items: menuLinks.filter((l) => l.dailyMenuId === m.id),
        })),
        plans,
        payments: messPayments,
        expenses: messExpenses,
        invoices: messInvoices,
      });
    } catch (error) {
      console.error('Owner overview failed:', error);
      res.status(500).json({ error: 'Unable to load mess operations overview.' });
    }
  },
);

app.post(
  '/api/owner/messes/:messId/branches',
  requireAuth,
  requireMessRole(['mess_owner']),
  async (req: AuthRequest, res) => {
    const parsed = createBranchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid branch' });
      return;
    }
    try {
      const messId = req.params['messId'] as string;
      const [branch] = await db
        .insert(branches)
        .values({ messId, ...parsed.data })
        .returning();
      res.status(201).json({ branch });
    } catch (error) {
      console.error('Branch creation error:', error);
      res.status(500).json({ error: 'Unable to create branch (code must be unique).' });
    }
  },
);

app.post(
  '/api/owner/messes/:messId/customers',
  requireAuth,
  requireMessRole(['mess_owner', 'branch_manager']),
  async (req: AuthRequest, res) => {
    const parsed = createCustomerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid customer' });
      return;
    }
    try {
      const messId = req.params['messId'] as string;
      const [customer] = await db
        .insert(customers)
        .values({
          messId,
          branchId: parsed.data.branchId,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          email: parsed.data.email || null,
          roomOrEmpCode: parsed.data.roomOrEmpCode || null,
          dietaryPreference: parsed.data.dietaryPreference,
        })
        .returning();
      res.status(201).json({ customer });
    } catch (error) {
      console.error('Create customer error:', error);
      res.status(500).json({ error: 'Unable to add customer.' });
    }
  },
);

app.post(
  '/api/owner/messes/:messId/staff',
  requireAuth,
  requireMessRole(['mess_owner']),
  async (req: AuthRequest, res) => {
    const parsed = createStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff' });
      return;
    }
    try {
      const messId = req.params['messId'] as string;
      const [member] = await db
        .insert(staff)
        .values({ messId, ...parsed.data })
        .returning();
      res.status(201).json({ staff: member });
    } catch (error) {
      console.error('Create staff error:', error);
      res.status(500).json({ error: 'Unable to add staff member.' });
    }
  },
);

app.post(
  '/api/owner/messes/:messId/menu-items',
  requireAuth,
  requireMessRole(['mess_owner', 'branch_manager']),
  async (req: AuthRequest, res) => {
    const parsed = createMenuItemSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid dish' });
      return;
    }
    try {
      const messId = req.params['messId'] as string;
      const [item] = await db
        .insert(menuItems)
        .values({
          messId,
          name: parsed.data.name,
          description: parsed.data.description || null,
          category: parsed.data.category,
          dietaryType: parsed.data.dietaryType,
          calories: parsed.data.calories ?? null,
        })
        .returning();
      res.status(201).json({ item });
    } catch (error) {
      console.error('Create menu item error:', error);
      res.status(500).json({ error: 'Unable to create menu item.' });
    }
  },
);

app.post(
  '/api/owner/messes/:messId/daily-menus',
  requireAuth,
  requireMessRole(['mess_owner', 'branch_manager']),
  async (req: AuthRequest, res) => {
    const parsed = upsertDailyMenuSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid menu' });
      return;
    }
    try {
      const messId = req.params['messId'] as string;
      const d = parsed.data;

      const menu = await db.transaction(async (tx) => {
        const [upserted] = await tx
          .insert(dailyMenus)
          .values({
            messId,
            branchId: d.branchId,
            menuDate: d.menuDate,
            mealType: d.mealType,
            startTime: d.startTime,
            endTime: d.endTime,
            notes: d.notes || null,
            isPublished: true,
          })
          .onConflictDoUpdate({
            target: [dailyMenus.branchId, dailyMenus.menuDate, dailyMenus.mealType],
            set: {
              startTime: d.startTime,
              endTime: d.endTime,
              notes: d.notes || null,
              isPublished: true,
              updatedAt: new Date(),
            },
          })
          .returning();

        await tx
          .delete(dailyMenuItems)
          .where(eq(dailyMenuItems.dailyMenuId, upserted.id));

        await tx.insert(dailyMenuItems).values(
          d.itemIds.map((itemId, idx) => ({
            dailyMenuId: upserted.id,
            menuItemId: itemId,
            servingOrder: idx + 1,
            isSpecial: idx === 0,
          })),
        );

        return upserted;
      });

      res.status(201).json({ menu });
    } catch (error) {
      console.error('Publish daily menu error:', error);
      res.status(500).json({ error: 'Unable to publish daily menu.' });
    }
  },
);

app.post(
  '/api/owner/messes/:messId/plans',
  requireAuth,
  requireMessRole(['mess_owner']),
  async (req: AuthRequest, res) => {
    const parsed = createSubscriptionPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid plan' });
      return;
    }
    try {
      const messId = req.params['messId'] as string;
      const d = parsed.data;
      const [plan] = await db
        .insert(subscriptionPlans)
        .values({
          messId,
          branchId: d.branchId ?? null,
          name: d.name,
          description: d.description || null,
          cadence: d.cadence,
          durationDays: d.durationDays,
          pricePaise: rupeesToPaise(d.priceRupees),
          mealAllowance: d.mealAllowance,
          includedMeals: d.includedMeals,
          maxPauseDays: d.maxPauseDays,
        })
        .returning();
      res.status(201).json({ plan });
    } catch (error) {
      console.error('Create plan error:', error);
      res.status(500).json({ error: 'Unable to create subscription plan.' });
    }
  },
);

app.post(
  '/api/owner/messes/:messId/expenses',
  requireAuth,
  requireMessRole(['mess_owner', 'branch_manager']),
  async (req: AuthRequest, res) => {
    const parsed = createExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid expense' });
      return;
    }
    try {
      const messId = req.params['messId'] as string;
      const d = parsed.data;
      const [expense] = await db
        .insert(expenses)
        .values({
          messId,
          branchId: d.branchId,
          category: d.category,
          title: d.title,
          vendorName: d.vendorName || null,
          amountPaise: rupeesToPaise(d.amountRupees),
          expenseDate: d.expenseDate,
          recordedByProfileId: req.profile!.id,
          notes: d.notes || null,
        })
        .returning();
      res.status(201).json({ expense });
    } catch (error) {
      console.error('Create expense error:', error);
      res.status(500).json({ error: 'Unable to record expense.' });
    }
  },
);

// ============================================================================
// RAZORPAY WEBHOOK & SUPPORT TICKETS
// ============================================================================
app.post('/api/webhooks/razorpay', async (req, res) => {
  try {
    const webhookSecret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    const signature = req.headers['x-razorpay-signature'];

    if (webhookSecret && typeof signature === 'string') {
      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(JSON.stringify(req.body))
        .digest('hex');
      if (signature !== expected) {
        res.status(400).json({ error: 'Invalid webhook signature' });
        return;
      }
    }

    const eventType = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;
    if (eventType === 'payment.captured' && paymentEntity?.order_id) {
      await db
        .update(payments)
        .set({
          status: 'captured',
          razorpayPaymentId: paymentEntity.id,
          updatedAt: new Date(),
        })
        .where(eq(payments.razorpayOrderId, String(paymentEntity.order_id)));
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

app.post('/api/customer/tickets', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSupportTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid ticket' });
    return;
  }
  try {
    const [ticket] = await db
      .insert(supportTickets)
      .values({
        messId: parsed.data.messId ?? null,
        profileId: req.profile!.id,
        subject: parsed.data.subject,
        description: parsed.data.description,
        category: parsed.data.category,
        priority: parsed.data.priority,
      })
      .returning();
    res.status(201).json({ ticket });
  } catch (error) {
    console.error('Ticket creation error:', error);
    res.status(500).json({ error: 'Unable to submit support ticket.' });
  }
});

// ============================================================================
// SUPER ADMIN WEB DASHBOARD ENDPOINTS (Strict server-side super_admin check)
// ============================================================================
app.get(
  '/api/admin/overview',
  requireAuth,
  requireSuperAdmin,
  async (_req: AuthRequest, res) => {
    try {
      const allMesses = await db
        .select({
          id: messes.id,
          name: messes.name,
          slug: messes.slug,
          businessType: messes.businessType,
          city: messes.city,
          state: messes.state,
          gstin: messes.gstin,
          approvalStatus: messes.approvalStatus,
          createdAt: messes.createdAt,
          ownerName: profiles.fullName,
          ownerEmail: profiles.email,
        })
        .from(messes)
        .innerJoin(profiles, eq(messes.ownerProfileId, profiles.id))
        .orderBy(desc(messes.createdAt));

      const allPlans = await db.select().from(saasPlans);
      const allMessSubs = await db
        .select({
          id: messSubscriptions.id,
          messId: messSubscriptions.messId,
          messName: messes.name,
          planName: saasPlans.name,
          billingCycle: saasPlans.billingCycle,
          status: messSubscriptions.status,
          pricePaise: messSubscriptions.pricePaise,
          startDate: messSubscriptions.startDate,
          endDate: messSubscriptions.endDate,
        })
        .from(messSubscriptions)
        .innerJoin(messes, eq(messSubscriptions.messId, messes.id))
        .innerJoin(saasPlans, eq(messSubscriptions.saasPlanId, saasPlans.id));

      const allPayments = await db
        .select()
        .from(payments)
        .orderBy(desc(payments.createdAt))
        .limit(40);

      const [{ value: totalCustomerCount }] = await db
        .select({ value: count() })
        .from(customers);

      const [{ value: totalAttendanceCount }] = await db
        .select({ value: count() })
        .from(mealAttendance);

      const tickets = await db
        .select({
          id: supportTickets.id,
          subject: supportTickets.subject,
          description: supportTickets.description,
          category: supportTickets.category,
          priority: supportTickets.priority,
          status: supportTickets.status,
          resolutionNotes: supportTickets.resolutionNotes,
          createdAt: supportTickets.createdAt,
          requesterEmail: profiles.email,
        })
        .from(supportTickets)
        .innerJoin(profiles, eq(supportTickets.profileId, profiles.id))
        .orderBy(desc(supportTickets.createdAt));

      const logs = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(40);

      const saasRevenuePaise = allPayments
        .filter((p) => p.paymentScope === 'saas_billing' && p.status === 'captured')
        .reduce((sum, p) => sum + p.amountPaise, 0);

      const customerGmvPaise = allPayments
        .filter((p) => p.paymentScope === 'customer_meal' && p.status === 'captured')
        .reduce((sum, p) => sum + p.amountPaise, 0);

      res.json({
        metrics: {
          totalMesses: allMesses.length,
          approvedMesses: allMesses.filter((m) => m.approvalStatus === 'approved').length,
          pendingApprovals: allMesses.filter((m) => m.approvalStatus === 'pending').length,
          totalCustomers: Number(totalCustomerCount),
          totalMealsServed: Number(totalAttendanceCount),
          saasRevenuePaise,
          customerGmvPaise,
        },
        messes: allMesses,
        saasPlans: allPlans,
        messSubscriptions: allMessSubs,
        transactions: allPayments,
        tickets,
        auditLogs: logs,
      });
    } catch (error) {
      console.error('Admin overview failed:', error);
      res.status(500).json({ error: 'Unable to load platform admin overview.' });
    }
  },
);

app.patch(
  '/api/admin/messes/:messId/approval',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    const messId = req.params['messId'] as string;
    const status = req.body?.approvalStatus;
    if (!['approved', 'suspended', 'pending'].includes(status)) {
      res.status(400).json({ error: 'Invalid approvalStatus.' });
      return;
    }

    try {
      const [updated] = await db
        .update(messes)
        .set({ approvalStatus: status, updatedAt: new Date() })
        .where(eq(messes.id, messId))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Mess business not found.' });
        return;
      }

      await db.insert(auditLogs).values({
        messId,
        actorProfileId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: 'super_admin',
        action: `MESS_APPROVAL_${String(status).toUpperCase()}`,
        entityType: 'mess',
        entityId: messId,
      });

      await db.insert(notifications).values({
        messId,
        profileId: updated.ownerProfileId,
        title: `Business Status: ${status.toUpperCase()}`,
        body: `${updated.name} verification status was updated to ${status}.`,
        category: 'compliance',
      });

      res.json({ mess: updated });
    } catch (error) {
      console.error('Admin approval update failed:', error);
      res.status(500).json({ error: 'Failed to update mess approval.' });
    }
  },
);

app.patch(
  '/api/admin/tickets/:ticketId',
  requireAuth,
  requireSuperAdmin,
  async (req: AuthRequest, res) => {
    const ticketId = req.params['ticketId'] as string;
    const status = req.body?.status;
    const resolutionNotes = req.body?.resolutionNotes;
    if (!['open', 'in_progress', 'resolved', 'closed'].includes(status)) {
      res.status(400).json({ error: 'Invalid ticket status.' });
      return;
    }

    try {
      const [updated] = await db
        .update(supportTickets)
        .set({
          status,
          resolutionNotes:
            typeof resolutionNotes === 'string' ? resolutionNotes : undefined,
          updatedAt: new Date(),
        })
        .where(eq(supportTickets.id, ticketId))
        .returning();

      await db.insert(auditLogs).values({
        actorProfileId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: 'super_admin',
        action: 'SUPPORT_TICKET_UPDATED',
        entityType: 'support_ticket',
        entityId: ticketId,
        metadata: { status },
      });

      res.json({ ticket: updated });
    } catch (error) {
      console.error('Ticket update failed:', error);
      res.status(500).json({ error: 'Unable to update ticket.' });
    }
  },
);

// ============================================================================
// VITE MIDDLEWARE & STATIC PRODUCTION SERVING
// ============================================================================
async function startServer() {
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MessMate server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MessMate server:', err);
  process.exit(1);
});
