import { z } from 'zod';

export const mealTypeSchema = z.enum(['breakfast', 'lunch', 'snacks', 'dinner']);
export const dietaryTypeSchema = z.enum(['veg', 'jain', 'non_veg']);
export const planCadenceSchema = z.enum(['daily', 'weekly', 'monthly', 'custom']);
export const subscriptionStatusSchema = z.enum([
  'pending',
  'active',
  'paused',
  'expired',
  'cancelled',
]);
export const expenseCategorySchema = z.enum([
  'groceries',
  'dairy',
  'gas_utilities',
  'staff_salary',
  'rent',
  'maintenance',
  'other',
]);
export const languageSchema = z.enum(['en', 'hi', 'gu']);

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z
    .string()
    .trim()
    .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number')
    .optional()
    .or(z.literal('')),
  preferredLanguage: languageSchema.default('en'),
});

export const createMessSchema = z.object({
  name: z.string().trim().min(3).max(120),
  businessType: z.enum([
    'college_mess',
    'hostel_pg',
    'tiffin_service',
    'corporate_cafeteria',
    'industrial_canteen',
  ]),
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  gstin: z.string().trim().max(20).optional().or(z.literal('')),
  branchName: z.string().trim().min(2).max(100),
  branchAddress: z.string().trim().min(5).max(240),
  branchPhone: z.string().trim().min(8).max(20),
});

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(20),
  address: z.string().trim().min(5).max(240),
  city: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(8).max(20),
  breakfastWindow: z.string().trim().default('07:30-09:30'),
  lunchWindow: z.string().trim().default('12:00-14:30'),
  snacksWindow: z.string().trim().default('16:30-18:00'),
  dinnerWindow: z.string().trim().default('19:30-21:45'),
});

export const createCustomerSchema = z.object({
  branchId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email().optional().or(z.literal('')),
  roomOrEmpCode: z.string().trim().max(40).optional().or(z.literal('')),
  dietaryPreference: dietaryTypeSchema.default('veg'),
});

export const createStaffSchema = z.object({
  branchId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email(),
  designation: z.string().trim().min(2).max(80),
  role: z.enum(['branch_manager', 'staff']).default('staff'),
});

export const createMenuItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  category: z.string().trim().min(2).max(60),
  dietaryType: dietaryTypeSchema.default('veg'),
  calories: z.number().int().min(0).max(3000).optional(),
});

export const upsertDailyMenuSchema = z.object({
  branchId: z.string().uuid(),
  menuDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: mealTypeSchema,
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  notes: z.string().trim().max(300).optional().or(z.literal('')),
  itemIds: z.array(z.string().uuid()).min(1).max(20),
});

export const createSubscriptionPlanSchema = z.object({
  branchId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  cadence: planCadenceSchema,
  durationDays: z.number().int().min(1).max(365),
  priceRupees: z.number().positive().max(200000),
  mealAllowance: z.number().int().min(1).max(500),
  includedMeals: z.array(mealTypeSchema).min(1),
  maxPauseDays: z.number().int().min(0).max(60).default(5),
});

export const subscribePlanSchema = z.object({
  messId: z.string().uuid(),
  branchId: z.string().uuid(),
  planId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentMethod: z.enum(['razorpay_test', 'upi_manual']).default('razorpay_test'),
});

export const issueQrPassSchema = z.object({
  subscriptionId: z.string().uuid(),
  mealType: mealTypeSchema,
});

export const verifyQrPassSchema = z.object({
  qrPayload: z.string().min(20).max(4000),
  branchId: z.string().uuid(),
});

export const manualAttendanceSchema = z.object({
  branchId: z.string().uuid(),
  customerId: z.string().uuid(),
  subscriptionId: z.string().uuid(),
  mealType: mealTypeSchema,
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const createExpenseSchema = z.object({
  branchId: z.string().uuid(),
  category: expenseCategorySchema,
  title: z.string().trim().min(2).max(140),
  vendorName: z.string().trim().max(120).optional().or(z.literal('')),
  amountRupees: z.number().positive().max(5000000),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(300).optional().or(z.literal('')),
});

export const createSupportTicketSchema = z.object({
  messId: z.string().uuid().nullable().optional(),
  subject: z.string().trim().min(4).max(140),
  description: z.string().trim().min(10).max(1000),
  category: z.enum(['billing', 'qr_attendance', 'menu', 'account', 'technical']),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
});
