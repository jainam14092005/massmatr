export type PlatformRole = 'super_admin' | 'user';

export type MessRole = 'mess_owner' | 'branch_manager' | 'staff' | 'customer';

export type AnyRole = PlatformRole | MessRole;

export type MealType = 'breakfast' | 'lunch' | 'snacks' | 'dinner';

export type DietaryType = 'veg' | 'jain' | 'non_veg';

export type PlanCadence = 'daily' | 'weekly' | 'monthly' | 'custom';

export type SubscriptionStatus =
  | 'pending'
  | 'active'
  | 'paused'
  | 'expired'
  | 'cancelled';

export type MessApprovalStatus = 'pending' | 'approved' | 'suspended';

export type InvoiceStatus =
  | 'issued'
  | 'paid'
  | 'partially_paid'
  | 'overdue'
  | 'refunded';

export type PaymentStatus =
  | 'created'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refunded';

export type ExpenseCategory =
  | 'groceries'
  | 'dairy'
  | 'gas_utilities'
  | 'staff_salary'
  | 'rent'
  | 'maintenance'
  | 'other';

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export type TicketPriority = 'low' | 'medium' | 'high';

export type SupportedLanguage = 'en' | 'hi' | 'gu';

export interface WorkspaceMembership {
  id: string;
  messId: string;
  messName: string;
  messCity: string;
  approvalStatus: MessApprovalStatus;
  branchId: string | null;
  branchName: string | null;
  role: MessRole;
}

export interface AuthSessionContext {
  profile: {
    id: string;
    firebaseUid: string;
    fullName: string;
    email: string;
    phone: string | null;
    preferredLanguage: SupportedLanguage;
    platformRole: PlatformRole;
  };
  memberships: WorkspaceMembership[];
}
