import { and, count, eq } from 'drizzle-orm';
import { db } from './index.ts';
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
  saasPlans,
  staff,
  subscriptionPlans,
  subscriptions,
  supportTickets,
} from './schema.ts';
import { addDaysIST, getTodayIST } from '../../packages/shared-utils/index.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureBaseCatalogSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runInitialSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

async function runInitialSeed(): Promise<void> {
  const [{ value: messCount }] = await db.select({ value: count() }).from(messes);
  if (Number(messCount) > 0) {
    return;
  }

  const today = getTodayIST();
  const in25Days = addDaysIST(today, 25);
  const fiveDaysAgo = addDaysIST(today, -5);
  const yesterday = addDaysIST(today, -1);

  // 1. Seed SaaS plans
  const [starterPlan, growthPlan, annualPlan] = await db
    .insert(saasPlans)
    .values([
      {
        name: 'Starter Kitchen',
        code: 'STARTER_MONTHLY',
        description: 'For single-branch hostels & tiffin services up to 150 members.',
        billingCycle: 'monthly',
        pricePaise: 149900,
        maxBranches: 1,
        maxCustomers: 150,
        features: ['QR Meal Pass & Scanner', 'Daily & Weekly Menus', 'Razorpay Invoices'],
      },
      {
        name: 'Growth Campus',
        code: 'GROWTH_MONTHLY',
        description: 'For multi-branch college messes & PG chains up to 800 members.',
        billingCycle: 'monthly',
        pricePaise: 299900,
        maxBranches: 5,
        maxCustomers: 800,
        features: ['Multi-branch RBAC', 'Expense & Margin Ledger', 'Automated Renewals'],
      },
      {
        name: 'Enterprise Annual',
        code: 'ENTERPRISE_ANNUAL',
        description: 'For university campuses & industrial canteens with unlimited branches.',
        billingCycle: 'annual',
        pricePaise: 2499900,
        maxBranches: 25,
        maxCustomers: 5000,
        features: ['Unlimited Staff & Counters', 'Priority WhatsApp & Support', 'Custom Audit Exports'],
      },
    ])
    .returning();

  // 2. Seed pilot owner profile
  const [ownerProfile] = await db
    .insert(profiles)
    .values({
      firebaseUid: 'seed_owner_annapurna',
      fullName: 'Raghavendra Patel',
      email: 'raghav@annapurnamess.in',
      phone: '+919825011223',
      preferredLanguage: 'en',
      platformRole: 'user',
    })
    .returning();

  const [secondOwnerProfile] = await db
    .insert(profiles)
    .values({
      firebaseUid: 'seed_owner_sattvik',
      fullName: 'Meera Deshmukh',
      email: 'meera@sattviktiffins.in',
      phone: '+919822044556',
      preferredLanguage: 'en',
      platformRole: 'user',
    })
    .returning();

  // 3. Seed Messes
  const [annapurnaMess, sattvikMess] = await db
    .insert(messes)
    .values([
      {
        ownerProfileId: ownerProfile.id,
        name: 'Annapurna Dining Hall',
        slug: 'annapurna-dining-hall',
        businessType: 'college_mess',
        city: 'Gandhinagar',
        state: 'Gujarat',
        gstin: '24AABCA9182K1Z5',
        approvalStatus: 'approved',
        pausePolicyDays: 7,
      },
      {
        ownerProfileId: secondOwnerProfile.id,
        name: 'Sattvik Home Tiffins',
        slug: 'sattvik-home-tiffins',
        businessType: 'tiffin_service',
        city: 'Pune',
        state: 'Maharashtra',
        gstin: '27AADCS7721M1Z2',
        approvalStatus: 'pending',
        pausePolicyDays: 5,
      },
    ])
    .returning();

  // 4. Seed Branches
  const [northBranch, southBranch, puneBranch] = await db
    .insert(branches)
    .values([
      {
        messId: annapurnaMess.id,
        name: 'Hostel Block A Mess',
        code: 'HBA-01',
        address: 'Academic Spine Road, Sector 19, Gandhinagar',
        city: 'Gandhinagar',
        phone: '+917923241100',
      },
      {
        messId: annapurnaMess.id,
        name: 'Faculty & Research Canteen',
        code: 'FRC-02',
        address: 'Innovation Wing Ground Floor, Gandhinagar',
        city: 'Gandhinagar',
        phone: '+917923241188',
      },
      {
        messId: sattvikMess.id,
        name: 'Kothrud Central Kitchen',
        code: 'KCK-01',
        address: 'Paud Road, Near MIT Gate, Pune',
        city: 'Pune',
        phone: '+912025431122',
      },
    ])
    .returning();

  // 5. Memberships & SaaS Subscriptions
  await db.insert(messMembers).values([
    {
      messId: annapurnaMess.id,
      branchId: null,
      profileId: ownerProfile.id,
      role: 'mess_owner',
    },
    {
      messId: sattvikMess.id,
      branchId: null,
      profileId: secondOwnerProfile.id,
      role: 'mess_owner',
    },
  ]);

  const [annapurnaSaasSub] = await db
    .insert(messSubscriptions)
    .values([
      {
        messId: annapurnaMess.id,
        saasPlanId: growthPlan.id,
        status: 'active',
        startDate: fiveDaysAgo,
        endDate: in25Days,
        pricePaise: growthPlan.pricePaise,
      },
      {
        messId: sattvikMess.id,
        saasPlanId: starterPlan.id,
        status: 'trial',
        startDate: today,
        endDate: addDaysIST(today, 14),
        pricePaise: starterPlan.pricePaise,
      },
    ])
    .returning();

  // 6. Staff
  await db.insert(staff).values([
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      fullName: 'Sureshbhai Solanki',
      phone: '+919825099881',
      email: 'suresh@annapurnamess.in',
      designation: 'Head Mess Supervisor',
      role: 'branch_manager',
    },
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      fullName: 'Kavita Parmar',
      phone: '+919724055112',
      email: 'kavita@annapurnamess.in',
      designation: 'QR Counter Attendant',
      role: 'staff',
    },
  ]);

  // 7. Menu items & Daily Menus
  const insertedItems = await db
    .insert(menuItems)
    .values([
      {
        messId: annapurnaMess.id,
        name: 'Kanda Poha & Roasted Peanuts',
        description: 'Steamed flattened rice tempered with mustard seeds, curry leaves, and fresh lime.',
        category: 'Breakfast',
        dietaryType: 'veg',
        calories: 340,
        imageUrl: '/src/assets/images/messmate_breakfast_poha_1797411847984.jpg',
      },
      {
        messId: annapurnaMess.id,
        name: 'Adrak Masala Chai',
        description: 'Freshly brewed Assam tea with crushed ginger and green cardamom.',
        category: 'Beverages',
        dietaryType: 'veg',
        calories: 110,
      },
      {
        messId: annapurnaMess.id,
        name: 'Paneer Matar Makhani',
        description: 'Soft malai paneer cubes simmered with green peas in tomato-cashew gravy.',
        category: 'Main Course',
        dietaryType: 'veg',
        calories: 420,
        imageUrl: '/src/assets/images/messmate_thali_hero_1797411847654.jpg',
      },
      {
        messId: annapurnaMess.id,
        name: 'Gujarati Dal Tadka',
        description: 'Yellow toor dal finished with cumin, curry leaf, and whole red chilli tempering.',
        category: 'Main Course',
        dietaryType: 'jain',
        calories: 210,
      },
      {
        messId: annapurnaMess.id,
        name: 'Ghee Phulka Roti & Jeera Rice',
        description: 'Whole-wheat soft rotis brushed with cow ghee alongside fragrant cumin basmati rice.',
        category: 'Breads & Rice',
        dietaryType: 'jain',
        calories: 460,
      },
      {
        messId: annapurnaMess.id,
        name: 'Masala Chaas & Kachumber',
        description: 'Roasted cumin buttermilk with crisp cucumber-tomato-onion salad.',
        category: 'Sides',
        dietaryType: 'veg',
        calories: 95,
      },
      {
        messId: annapurnaMess.id,
        name: 'Samosa & Mint Chutney',
        description: 'Crisp spiced potato-pea pastry served hot with coriander chutney.',
        category: 'Snacks',
        dietaryType: 'veg',
        calories: 280,
      },
      {
        messId: annapurnaMess.id,
        name: 'Punjabi Rajma Masala & Tiffin Combo',
        description: 'Slow-cooked red kidney beans with ginger juliennes, steamed rice, and 4 rotis.',
        category: 'Main Course',
        dietaryType: 'veg',
        calories: 540,
        imageUrl: '/src/assets/images/messmate_dinner_tiffin_1797411848059.jpg',
      },
    ])
    .returning();

  const [poha, chai, paneer, dal, rotiRice, chaas, samosa, rajma] = insertedItems;

  const menuDates = [yesterday, today, addDaysIST(today, 1), addDaysIST(today, 2)];
  for (const d of menuDates) {
    const [bMenu, lMenu, sMenu, dMenu] = await db
      .insert(dailyMenus)
      .values([
        {
          messId: annapurnaMess.id,
          branchId: northBranch.id,
          menuDate: d,
          mealType: 'breakfast',
          startTime: '07:30',
          endTime: '09:30',
          notes: 'Served hot with fresh lemon wedges and green chillies.',
        },
        {
          messId: annapurnaMess.id,
          branchId: northBranch.id,
          menuDate: d,
          mealType: 'lunch',
          startTime: '12:00',
          endTime: '14:30',
          notes: 'Unlimited phulka rotis and buttermilk during dining hours.',
        },
        {
          messId: annapurnaMess.id,
          branchId: northBranch.id,
          menuDate: d,
          mealType: 'snacks',
          startTime: '16:30',
          endTime: '18:00',
          notes: 'Evening counter closes promptly at 6:00 PM.',
        },
        {
          messId: annapurnaMess.id,
          branchId: northBranch.id,
          menuDate: d,
          mealType: 'dinner',
          startTime: '19:30',
          endTime: '21:45',
          notes: 'Jain counter available on Bay 2.',
        },
      ])
      .returning();

    await db.insert(dailyMenuItems).values([
      { dailyMenuId: bMenu.id, menuItemId: poha.id, servingOrder: 1, isSpecial: true },
      { dailyMenuId: bMenu.id, menuItemId: chai.id, servingOrder: 2, isSpecial: false },
      { dailyMenuId: lMenu.id, menuItemId: paneer.id, servingOrder: 1, isSpecial: true },
      { dailyMenuId: lMenu.id, menuItemId: dal.id, servingOrder: 2, isSpecial: false },
      { dailyMenuId: lMenu.id, menuItemId: rotiRice.id, servingOrder: 3, isSpecial: false },
      { dailyMenuId: lMenu.id, menuItemId: chaas.id, servingOrder: 4, isSpecial: false },
      { dailyMenuId: sMenu.id, menuItemId: samosa.id, servingOrder: 1, isSpecial: true },
      { dailyMenuId: sMenu.id, menuItemId: chai.id, servingOrder: 2, isSpecial: false },
      { dailyMenuId: dMenu.id, menuItemId: rajma.id, servingOrder: 1, isSpecial: true },
      { dailyMenuId: dMenu.id, menuItemId: rotiRice.id, servingOrder: 2, isSpecial: false },
    ]);
  }

  // 8. Subscription Plans (Customer plans)
  const [monthlyAll, lunchDinner, weeklyTrial] = await db
    .insert(subscriptionPlans)
    .values([
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        name: 'Monthly All-Meals Pass',
        description: 'Breakfast, Lunch, Snacks & Dinner — 90 flexible meal credits for 30 days.',
        cadence: 'monthly',
        durationDays: 30,
        pricePaise: 380000, // ₹3,800
        mealAllowance: 90,
        includedMeals: ['breakfast', 'lunch', 'snacks', 'dinner'],
        maxPauseDays: 7,
      },
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        name: 'Lunch & Dinner Saver',
        description: 'Two wholesome thali meals daily — 52 meal credits over 30 days.',
        cadence: 'monthly',
        durationDays: 30,
        pricePaise: 295000, // ₹2,950
        mealAllowance: 52,
        includedMeals: ['lunch', 'dinner'],
        maxPauseDays: 5,
      },
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        name: '7-Day Campus Trial',
        description: 'Try all four daily meals for a full week before committing monthly.',
        cadence: 'weekly',
        durationDays: 7,
        pricePaise: 95000, // ₹950
        mealAllowance: 21,
        includedMeals: ['breakfast', 'lunch', 'snacks', 'dinner'],
        maxPauseDays: 1,
      },
      {
        messId: sattvikMess.id,
        branchId: puneBranch.id,
        name: 'Home Tiffin Monthly (Lunch + Dinner)',
        description: 'Freshly packed steel tiffin meals — 50 credits per month.',
        cadence: 'monthly',
        durationDays: 30,
        pricePaise: 340000,
        mealAllowance: 50,
        includedMeals: ['lunch', 'dinner'],
        maxPauseDays: 6,
      },
    ])
    .returning();

  // 9. Sample Customers, Subscriptions, Credits, Invoices, Payments, Attendance
  const [cust1, cust2, cust3] = await db
    .insert(customers)
    .values([
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        fullName: 'Aarav Mehta',
        phone: '+919898112233',
        email: 'aarav.mehta@campus.edu.in',
        roomOrEmpCode: 'B-204',
        dietaryPreference: 'veg',
        status: 'active',
        outstandingPaise: 0,
      },
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        fullName: 'Priya Nair',
        phone: '+919898223344',
        email: 'priya.nair@campus.edu.in',
        roomOrEmpCode: 'G-112',
        dietaryPreference: 'veg',
        status: 'active',
        outstandingPaise: 295000,
      },
      {
        messId: annapurnaMess.id,
        branchId: southBranch.id,
        fullName: 'Siddharth Joshi',
        phone: '+919898334455',
        email: 'siddharth.j@campus.edu.in',
        roomOrEmpCode: 'FAC-08',
        dietaryPreference: 'jain',
        status: 'active',
        outstandingPaise: 0,
      },
    ])
    .returning();

  const [sub1, sub2] = await db
    .insert(subscriptions)
    .values([
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        customerId: cust1.id,
        planId: monthlyAll.id,
        startDate: fiveDaysAgo,
        endDate: in25Days,
        pricePaise: monthlyAll.pricePaise,
        status: 'active',
        mealAllowance: monthlyAll.mealAllowance,
      },
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        customerId: cust2.id,
        planId: lunchDinner.id,
        startDate: fiveDaysAgo,
        endDate: in25Days,
        pricePaise: lunchDinner.pricePaise,
        status: 'active',
        mealAllowance: lunchDinner.mealAllowance,
      },
    ])
    .returning();

  await db.insert(mealCredits).values([
    {
      messId: annapurnaMess.id,
      subscriptionId: sub1.id,
      customerId: cust1.id,
      totalCredits: 90,
      usedCredits: 2,
      remainingCredits: 88,
    },
    {
      messId: annapurnaMess.id,
      subscriptionId: sub2.id,
      customerId: cust2.id,
      totalCredits: 52,
      usedCredits: 1,
      remainingCredits: 51,
    },
  ]);

  await db.insert(mealAttendance).values([
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      customerId: cust1.id,
      subscriptionId: sub1.id,
      attendanceDate: yesterday,
      mealType: 'lunch',
      verificationMethod: 'qr',
    },
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      customerId: cust1.id,
      subscriptionId: sub1.id,
      attendanceDate: yesterday,
      mealType: 'dinner',
      verificationMethod: 'qr',
    },
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      customerId: cust2.id,
      subscriptionId: sub2.id,
      attendanceDate: today,
      mealType: 'breakfast',
      verificationMethod: 'manual',
    },
  ]);

  const [inv1, inv2] = await db
    .insert(invoices)
    .values([
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        customerId: cust1.id,
        subscriptionId: sub1.id,
        invoiceNumber: 'INV-2026-1001',
        subtotalPaise: 380000,
        taxPaise: 0,
        totalPaise: 380000,
        paidPaise: 380000,
        status: 'paid',
        dueDate: fiveDaysAgo,
      },
      {
        messId: annapurnaMess.id,
        branchId: northBranch.id,
        customerId: cust2.id,
        subscriptionId: sub2.id,
        invoiceNumber: 'INV-2026-1002',
        subtotalPaise: 295000,
        taxPaise: 0,
        totalPaise: 295000,
        paidPaise: 0,
        status: 'issued',
        dueDate: today,
      },
    ])
    .returning();

  await db.insert(payments).values([
    {
      messId: annapurnaMess.id,
      customerId: cust1.id,
      invoiceId: inv1.id,
      paymentScope: 'customer_meal',
      gateway: 'razorpay',
      razorpayOrderId: 'order_seed_1001',
      razorpayPaymentId: 'pay_seed_1001',
      idempotencyKey: 'seed_pay_cust1_1001',
      amountPaise: 380000,
      status: 'captured',
    },
    {
      messId: annapurnaMess.id,
      messSubscriptionId: annapurnaSaasSub.id,
      paymentScope: 'saas_billing',
      gateway: 'razorpay',
      razorpayOrderId: 'order_saas_2001',
      razorpayPaymentId: 'pay_saas_2001',
      idempotencyKey: 'seed_pay_saas_2001',
      amountPaise: growthPlan.pricePaise,
      status: 'captured',
    },
  ]);

  // 10. Expenses, Announcements, Tickets, Audit Logs
  await db.insert(expenses).values([
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      category: 'groceries',
      title: 'Basmati Rice & Toor Dal Wholesale Lot',
      vendorName: 'Shree Ganesh Agro Traders',
      amountPaise: 4250000, // ₹42,500
      expenseDate: yesterday,
      notes: '250 kg rice + 100 kg toor dal',
    },
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      category: 'dairy',
      title: 'Amul Paneer, Curd & Milk Weekly Supply',
      vendorName: 'Gandhinagar Dairy Depot',
      amountPaise: 1840000, // ₹18,400
      expenseDate: today,
    },
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      category: 'gas_utilities',
      title: 'Commercial LPG Cylinders (8 Units)',
      vendorName: 'BharatGas Industrial',
      amountPaise: 1520000, // ₹15,200
      expenseDate: fiveDaysAgo,
    },
  ]);

  await db.insert(announcements).values([
    {
      messId: annapurnaMess.id,
      branchId: northBranch.id,
      title: 'Sunday Special Kathiyawadi Thali',
      message: 'This Sunday lunch features Ringan no Olo, Bajra Rotla, and Churma Ladoo from 12:00 PM to 2:30 PM.',
      isPinned: true,
    },
  ]);

  await db.insert(supportTickets).values([
    {
      messId: sattvikMess.id,
      profileId: secondOwnerProfile.id,
      subject: 'Approve Kothrud Central Kitchen GSTIN verification',
      description: 'Uploaded our FSSAI and GST registration details for Sattvik Home Tiffins onboarding.',
      category: 'account',
      priority: 'high',
      status: 'open',
    },
  ]);

  await db.insert(auditLogs).values([
    {
      messId: annapurnaMess.id,
      actorProfileId: ownerProfile.id,
      actorEmail: ownerProfile.email,
      actorRole: 'mess_owner',
      action: 'MESS_APPROVED_AND_PROVISIONED',
      entityType: 'mess',
      entityId: annapurnaMess.id,
      metadata: { plan: 'GROWTH_MONTHLY', branches: 2 },
    },
  ]);

  // Suppress unused variable warning while keeping seed readable
  void weeklyTrial;
  void cust3;
}

/**
 * Grants the currently signed-in user full pilot memberships in PostgreSQL
 * so they can test Customer, Owner, Staff, and Super Admin workflows end-to-end.
 */
export async function provisionPilotSandboxForProfile(profileId: string, fullName: string, email: string) {
  await ensureBaseCatalogSeeded();

  const [annapurna] = await db
    .select()
    .from(messes)
    .where(eq(messes.slug, 'annapurna-dining-hall'))
    .limit(1);

  if (!annapurna) {
    throw new Error('Pilot mess catalog not initialized');
  }

  const [branch] = await db
    .select()
    .from(branches)
    .where(eq(branches.messId, annapurna.id))
    .limit(1);

  if (!branch) {
    throw new Error('Pilot branch not found');
  }

  // Upgrade platformRole to super_admin for pilot evaluation
  await db
    .update(profiles)
    .set({ platformRole: 'super_admin', updatedAt: new Date() })
    .where(eq(profiles.id, profileId));

  // Grant mess_owner and customer memberships on Annapurna Dining Hall
  for (const role of ['mess_owner', 'customer'] as const) {
    await db
      .insert(messMembers)
      .values({
        messId: annapurna.id,
        branchId: branch.id,
        profileId,
        role,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: [messMembers.messId, messMembers.profileId, messMembers.role],
        set: { isActive: true, branchId: branch.id, updatedAt: new Date() },
      });
  }

  // Ensure a customer record linked to this profile exists
  const existingCustomers = await db
    .select()
    .from(customers)
    .where(and(eq(customers.messId, annapurna.id), eq(customers.profileId, profileId)))
    .limit(1);

  let customerId = existingCustomers[0]?.id;
  if (!customerId) {
    const [createdCustomer] = await db
      .insert(customers)
      .values({
        messId: annapurna.id,
        branchId: branch.id,
        profileId,
        fullName,
        phone: '+919825012345',
        email,
        roomOrEmpCode: 'A-101',
        dietaryPreference: 'veg',
        status: 'active',
        outstandingPaise: 0,
      })
      .returning();
    customerId = createdCustomer.id;
  }

  // Ensure an active subscription & meal credits exist for this customer
  const existingSubs = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.customerId, customerId),
        eq(subscriptions.status, 'active'),
      ),
    )
    .limit(1);

  if (existingSubs.length === 0) {
    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.messId, annapurna.id))
      .limit(1);

    if (plan) {
      const today = getTodayIST();
      const endDate = addDaysIST(today, plan.durationDays);
      const [sub] = await db
        .insert(subscriptions)
        .values({
          messId: annapurna.id,
          branchId: branch.id,
          customerId,
          planId: plan.id,
          startDate: today,
          endDate,
          pricePaise: plan.pricePaise,
          status: 'active',
          mealAllowance: plan.mealAllowance,
        })
        .returning();

      await db.insert(mealCredits).values({
        messId: annapurna.id,
        subscriptionId: sub.id,
        customerId,
        totalCredits: plan.mealAllowance,
        usedCredits: 0,
        remainingCredits: plan.mealAllowance,
      });

      const invNum = `INV-${today.replaceAll('-', '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      const [inv] = await db
        .insert(invoices)
        .values({
          messId: annapurna.id,
          branchId: branch.id,
          customerId,
          subscriptionId: sub.id,
          invoiceNumber: invNum,
          subtotalPaise: plan.pricePaise,
          taxPaise: 0,
          totalPaise: plan.pricePaise,
          paidPaise: plan.pricePaise,
          status: 'paid',
          dueDate: today,
        })
        .returning();

      await db.insert(payments).values({
        messId: annapurna.id,
        customerId,
        invoiceId: inv.id,
        paymentScope: 'customer_meal',
        gateway: 'razorpay',
        razorpayOrderId: `order_pilot_${Date.now()}`,
        razorpayPaymentId: `pay_pilot_${Date.now()}`,
        idempotencyKey: `pilot_sub_${sub.id}`,
        amountPaise: plan.pricePaise,
        status: 'captured',
      });
    }
  }

  await db.insert(notifications).values({
    messId: annapurna.id,
    profileId,
    title: 'Pilot Workspace Activated',
    body: 'You now have live Customer, Mess Owner, Staff, and Super Admin access on Annapurna Dining Hall.',
    category: 'system',
  });
}
