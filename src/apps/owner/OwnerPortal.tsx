import React, { useEffect, useState } from 'react';
import { CheckCircle2, QrCode, ShieldAlert, UserCheck } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { formatINR, getTodayIST } from '../../../packages/shared-utils/index.ts';
import type {
  AuthSessionContext,
  ExpenseCategory,
  MealType,
} from '../../../packages/shared-types/index.ts';
import {
  EmptyState,
  LoadingRows,
  StatTile,
  StatusText,
} from '../../components/UiPrimitives.tsx';

interface OwnerOverviewPayload {
  todayIST: string;
  role: string;
  mess: {
    id: string;
    name: string;
    city: string;
    state: string;
    businessType: string;
    approvalStatus: string;
    gstin: string | null;
  };
  metrics: {
    totalCustomers: number;
    activeCustomers: number;
    activeSubscriptions: number;
    todayAttendanceCount: number;
    revenuePaise: number;
    expensePaise: number;
    outstandingPaise: number;
  };
  branches: Array<{
    id: string;
    name: string;
    code: string;
    city: string;
    address: string;
    phone: string;
  }>;
  customers: Array<{
    id: string;
    branchId: string;
    fullName: string;
    phone: string;
    email: string | null;
    roomOrEmpCode: string | null;
    dietaryPreference: string;
    status: string;
    outstandingPaise: number;
  }>;
  staff: Array<{
    id: string;
    branchId: string;
    fullName: string;
    phone: string;
    email: string;
    designation: string;
    role: string;
  }>;
  subscriptions: Array<{
    id: string;
    customerId: string;
    customerName: string;
    branchId: string;
    planName: string;
    status: string;
    startDate: string;
    endDate: string;
    pricePaise: number;
    remainingCredits: number | null;
    totalCredits: number | null;
  }>;
  todayAttendance: Array<{
    id: string;
    customerName: string;
    mealType: string;
    verificationMethod: string;
    checkedInAt: string;
  }>;
  menuItems: Array<{
    id: string;
    name: string;
    category: string;
    dietaryType: string;
    calories: number | null;
  }>;
  todaysMenus: Array<{
    id: string;
    mealType: string;
    startTime: string;
    endTime: string;
    items: Array<{ name: string; category: string }>;
  }>;
  plans: Array<{
    id: string;
    name: string;
    cadence: string;
    durationDays: number;
    pricePaise: number;
    mealAllowance: number;
    includedMeals: string[];
  }>;
  payments: Array<{
    id: string;
    amountPaise: number;
    status: string;
    gateway: string;
    razorpayPaymentId: string | null;
    createdAt: string;
  }>;
  expenses: Array<{
    id: string;
    category: string;
    title: string;
    vendorName: string | null;
    amountPaise: number;
    expenseDate: string;
  }>;
}

type OwnerTab = 'overview' | 'scanner' | 'menus' | 'people' | 'finance' | 'register';

export function OwnerPortal({
  session,
  prefilledQr,
  onClearPrefilledQr,
  onRefreshSession,
}: {
  session: AuthSessionContext;
  prefilledQr?: { payload: string; branchId: string } | null;
  onClearPrefilledQr?: () => void;
  onRefreshSession: () => void;
}) {
  const ownerMemberships = session.memberships.filter((m) =>
    ['mess_owner', 'branch_manager', 'staff'].includes(m.role),
  );

  const [selectedMessId, setSelectedMessId] = useState<string>(
    ownerMemberships[0]?.messId || '',
  );
  const [tab, setTab] = useState<OwnerTab>(
    prefilledQr ? 'scanner' : ownerMemberships.length ? 'overview' : 'register',
  );
  const [data, setData] = useState<OwnerOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // QR scanner state
  const [qrInput, setQrInput] = useState(prefilledQr?.payload || '');
  const [scanBranchId, setScanBranchId] = useState(prefilledQr?.branchId || '');
  const [scanResult, setScanResult] = useState<{
    customerName: string;
    mealType: string;
    remainingCredits: number;
  } | null>(null);

  // Manual attendance
  const [manualSubId, setManualSubId] = useState('');
  const [manualMealType, setManualMealType] = useState<MealType>('lunch');

  // Forms
  const [newMess, setNewMess] = useState({
    name: '',
    businessType: 'college_mess',
    city: '',
    state: '',
    gstin: '',
    branchName: 'Main Dining Hall',
    branchAddress: '',
    branchPhone: '',
  });
  const [newCust, setNewCust] = useState({
    branchId: '',
    fullName: '',
    phone: '',
    email: '',
    roomOrEmpCode: '',
    dietaryPreference: 'veg',
  });
  const [newStaff, setNewStaff] = useState({
    branchId: '',
    fullName: '',
    phone: '',
    email: '',
    designation: 'Counter Staff',
    role: 'staff',
  });
  const [newDish, setNewDish] = useState({
    name: '',
    category: 'Main Course',
    dietaryType: 'veg',
    calories: 320,
  });
  const [dailyMenuForm, setDailyMenuForm] = useState({
    branchId: '',
    menuDate: getTodayIST(),
    mealType: 'lunch' as MealType,
    startTime: '12:00',
    endTime: '14:30',
    selectedItemIds: [] as string[],
  });
  const [newPlan, setNewPlan] = useState({
    name: '',
    cadence: 'monthly',
    durationDays: 30,
    priceRupees: 3500,
    mealAllowance: 60,
  });
  const [newBranch, setNewBranch] = useState({
    name: '',
    code: '',
    address: '',
    city: '',
    phone: '',
  });
  const [newExpense, setNewExpense] = useState({
    branchId: '',
    category: 'groceries' as ExpenseCategory,
    title: '',
    vendorName: '',
    amountRupees: 2500,
    expenseDate: getTodayIST(),
  });

  useEffect(() => {
    if (prefilledQr) {
      setQrInput(prefilledQr.payload);
      setScanBranchId(prefilledQr.branchId);
      setTab('scanner');
    }
  }, [prefilledQr]);

  useEffect(() => {
    if (!selectedMessId && ownerMemberships[0]?.messId) {
      setSelectedMessId(ownerMemberships[0].messId);
    }
  }, [ownerMemberships, selectedMessId]);

  const loadOverview = async (messId: string) => {
    if (!messId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/owner/messes/${messId}/overview`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load mess operations');
      setData(json);
      const firstBranch = json.branches?.[0]?.id || '';
      if (!scanBranchId) setScanBranchId(firstBranch);
      setNewCust((prev) => ({ ...prev, branchId: prev.branchId || firstBranch }));
      setNewStaff((prev) => ({ ...prev, branchId: prev.branchId || firstBranch }));
      setDailyMenuForm((prev) => ({
        ...prev,
        branchId: prev.branchId || firstBranch,
      }));
      setNewExpense((prev) => ({
        ...prev,
        branchId: prev.branchId || firstBranch,
      }));
      if (!manualSubId && json.subscriptions?.[0]?.id) {
        setManualSubId(json.subscriptions[0].id);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedMessId && tab !== 'register') {
      void loadOverview(selectedMessId);
    }
  }, [selectedMessId]);

  const handleRegisterMess = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/owner/messes', {
        method: 'POST',
        body: JSON.stringify(newMess),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Registration failed');
      setNotice(
        `${json.mess.name} registered! Status is Pending Admin Approval.`,
      );
      setSelectedMessId(json.mess.id);
      onRefreshSession();
      setTab('overview');
      await loadOverview(json.mess.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    }
  };

  const handleVerifyQr = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setScanResult(null);
    try {
      const res = await authFetch('/api/attendance/verify-qr', {
        method: 'POST',
        body: JSON.stringify({ qrPayload: qrInput, branchId: scanBranchId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'QR verification failed');
      setScanResult({
        customerName: json.customer?.fullName || 'Member',
        mealType: json.attendance.mealType,
        remainingCredits: json.remainingCredits,
      });
      setNotice('QR check-in verified and 1 meal credit deducted atomically.');
      onClearPrefilledQr?.();
      if (selectedMessId) await loadOverview(selectedMessId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'QR verification rejected');
    }
  };

  const handleManualCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const sub = data?.subscriptions.find((s) => s.id === manualSubId);
    if (!sub) return;
    setError(null);
    try {
      const res = await authFetch('/api/attendance/manual', {
        method: 'POST',
        body: JSON.stringify({
          branchId: sub.branchId,
          customerId: sub.customerId,
          subscriptionId: sub.id,
          mealType: manualMealType,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Manual check-in failed');
      setNotice(
        `Manual check-in recorded for ${sub.customerName}. Remaining credits: ${json.remainingCredits}.`,
      );
      if (selectedMessId) await loadOverview(selectedMessId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Manual check-in failed');
    }
  };

  const handlePost = async (
    path: string,
    payload: unknown,
    successMsg: string,
  ) => {
    setError(null);
    try {
      const res = await authFetch(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Request failed');
      setNotice(successMsg);
      if (selectedMessId) await loadOverview(selectedMessId);
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Operation failed');
      return false;
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Tenant Switcher */}
      <div className="bg-white border border-[#E2DDD0] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="text-xs text-[#5A605D]">
              Owner &amp; Staff Console ·{' '}
              {data ? <StatusText status={data.mess.approvalStatus} /> : 'Business Portal'}
            </div>
            <h1 className="text-lg font-bold text-[#183C32]">
              {data?.mess.name || 'Register or Select Mess Business'}
            </h1>
          </div>
          {ownerMemberships.length > 0 ? (
            <select
              value={selectedMessId}
              onChange={(e) => {
                setSelectedMessId(e.target.value);
                setTab('overview');
              }}
              className="border border-[#E2DDD0] rounded-lg px-3 py-1.5 text-xs font-medium bg-[#FAF8F2]"
            >
              {ownerMemberships.map((m) => (
                <option key={m.id} value={m.messId}>
                  {m.messName} ({m.role.replace('_', ' ')})
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6F3EA] rounded-lg border border-[#E2DDD0]">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'scanner', label: 'QR Scanner' },
              { id: 'menus', label: 'Menus & Plans' },
              { id: 'people', label: 'Customers & Staff' },
              { id: 'finance', label: 'Branches & Finance' },
              { id: 'register', label: '+ Register Mess' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#183C32] text-[#F6F3EA]'
                  : 'text-[#464C49] hover:text-[#183C32]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="bg-[#FDF2F2] border border-[#E6B8B8] text-[#8E2424] rounded-xl px-4 py-3 text-sm flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="bg-[#EEF4EE] border border-[#B8CEB8] text-[#183C32] rounded-xl px-4 py-3 text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {tab === 'register' ? (
        <form
          onSubmit={handleRegisterMess}
          className="bg-white border border-[#E2DDD0] rounded-2xl p-6 max-w-2xl space-y-4"
        >
          <div>
            <h2 className="text-lg font-bold text-[#183C32]">
              Register a New Mess Business
            </h2>
            <p className="text-xs text-[#5A605D]">
              Creates an isolated tenant, primary dining branch, and 14-day SaaS trial in PostgreSQL.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5A605D] mb-1">
                Mess Business Name
              </label>
              <input
                value={newMess.name}
                onChange={(e) => setNewMess({ ...newMess, name: e.target.value })}
                required
                placeholder="e.g. Navjivan Hostel Dining"
                className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A605D] mb-1">
                Business Category
              </label>
              <select
                value={newMess.businessType}
                onChange={(e) =>
                  setNewMess({ ...newMess, businessType: e.target.value })
                }
                className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
              >
                <option value="college_mess">College / University Mess</option>
                <option value="hostel_pg">Hostel &amp; PG Dining</option>
                <option value="tiffin_service">Tiffin Service</option>
                <option value="corporate_cafeteria">Corporate Cafeteria</option>
                <option value="industrial_canteen">Industrial Canteen</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A605D] mb-1">
                City
              </label>
              <input
                value={newMess.city}
                onChange={(e) => setNewMess({ ...newMess, city: e.target.value })}
                required
                placeholder="Ahmedabad"
                className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A605D] mb-1">
                State
              </label>
              <input
                value={newMess.state}
                onChange={(e) => setNewMess({ ...newMess, state: e.target.value })}
                required
                placeholder="Gujarat"
                className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A605D] mb-1">
                Primary Branch Name
              </label>
              <input
                value={newMess.branchName}
                onChange={(e) =>
                  setNewMess({ ...newMess, branchName: e.target.value })
                }
                required
                className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A605D] mb-1">
                Branch Phone
              </label>
              <input
                value={newMess.branchPhone}
                onChange={(e) =>
                  setNewMess({ ...newMess, branchPhone: e.target.value })
                }
                required
                placeholder="+919825011223"
                className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A605D] mb-1">
              Branch Street Address
            </label>
            <input
              value={newMess.branchAddress}
              onChange={(e) =>
                setNewMess({ ...newMess, branchAddress: e.target.value })
              }
              required
              placeholder="University Road, Navrangpura"
              className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] cursor-pointer"
          >
            Submit Business Registration
          </button>
        </form>
      ) : !selectedMessId ? (
        <EmptyState
          title="No mess business linked to your account"
          description="Register your own mess kitchen or activate Pilot Sandbox from the top banner to manage customers, menus, and QR scanning."
          actionLabel="Register New Mess"
          onAction={() => setTab('register')}
        />
      ) : loading || !data ? (
        <LoadingRows rows={6} />
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatTile
                  label="Total / Active Customers"
                  value={`${data.metrics.totalCustomers} / ${data.metrics.activeCustomers}`}
                  hint={`${data.metrics.activeSubscriptions} active subscriptions`}
                />
                <StatTile
                  label="Today's Meal Attendance"
                  value={data.metrics.todayAttendanceCount}
                  hint={`Date: ${data.todayIST} IST`}
                />
                <StatTile
                  label="Captured Revenue"
                  value={formatINR(data.metrics.revenuePaise)}
                  hint={`Expenses: ${formatINR(data.metrics.expensePaise)}`}
                />
                <StatTile
                  label="Outstanding Dues"
                  value={formatINR(data.metrics.outstandingPaise)}
                  hint={`${data.branches.length} active branch(es)`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6">
                  <h2 className="text-base font-bold text-[#183C32] mb-4">
                    Today&apos;s Counter Check-ins ({data.todayIST})
                  </h2>
                  {data.todayAttendance.length === 0 ? (
                    <p className="text-sm text-[#5A605D]">No meals scanned yet today.</p>
                  ) : (
                    <div className="divide-y divide-[#ECE7DA]">
                      {data.todayAttendance.map((att) => (
                        <div
                          key={att.id}
                          className="py-2.5 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-[#183C32]">
                              {att.customerName}
                            </div>
                            <div className="text-[#5A605D] capitalize">
                              {att.mealType} · {att.verificationMethod.toUpperCase()}
                            </div>
                          </div>
                          <span className="font-mono text-[#5A605D] tabular-nums">
                            {new Date(att.checkedInAt).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6">
                  <h2 className="text-base font-bold text-[#183C32] mb-4">
                    Recent Customer Transactions
                  </h2>
                  {data.payments.length === 0 ? (
                    <p className="text-sm text-[#5A605D]">No transactions recorded.</p>
                  ) : (
                    <div className="divide-y divide-[#ECE7DA]">
                      {data.payments.slice(0, 6).map((p) => (
                        <div
                          key={p.id}
                          className="py-2.5 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-mono font-medium text-[#183C32]">
                              {p.razorpayPaymentId || p.id.slice(0, 12)}
                            </div>
                            <div className="text-[#5A605D] capitalize">
                              {p.gateway} · <StatusText status={p.status} />
                            </div>
                          </div>
                          <div className="font-semibold text-[#183C32] tabular-nums">
                            {formatINR(p.amountPaise)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'scanner' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleVerifyQr}
                className="lg:col-span-7 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <QrCode className="w-5 h-5 text-[#183C32]" />
                  <h2 className="text-base font-bold text-[#183C32]">
                    Counter QR Verification (Transactional)
                  </h2>
                </div>
                <p className="text-xs text-[#5A605D]">
                  Verifies HMAC signature, expiry, branch authorization, active subscription,
                  and blocks replay or duplicate meal check-ins in PostgreSQL.
                </p>

                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Scanning Branch Counter
                  </label>
                  <select
                    value={scanBranchId}
                    onChange={(e) => setScanBranchId(e.target.value)}
                    required
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  >
                    {data.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Signed QR Token Payload
                  </label>
                  <textarea
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    rows={4}
                    required
                    placeholder="Paste signed QR payload from Customer App..."
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs font-mono bg-[#FAF8F2]"
                  />
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] cursor-pointer"
                >
                  Verify &amp; Deduct Meal Credit
                </button>

                {scanResult ? (
                  <div className="p-4 rounded-xl bg-[#EEF4EE] border border-[#B8CEB8] text-[#183C32] flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-1">
                      <div className="text-sm font-bold">
                        Check-in Approved: {scanResult.customerName}
                      </div>
                      <div className="capitalize">
                        Meal: {scanResult.mealType} · Remaining Credits:{' '}
                        <span className="font-mono font-bold tabular-nums">
                          {scanResult.remainingCredits}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : null}
              </form>

              <form
                onSubmit={handleManualCheckIn}
                className="lg:col-span-5 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-[#183C32]" />
                  <h2 className="text-base font-bold text-[#183C32]">
                    Manual Counter Check-In
                  </h2>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Active Customer Subscription
                  </label>
                  <select
                    value={manualSubId}
                    onChange={(e) => setManualSubId(e.target.value)}
                    required
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  >
                    {data.subscriptions
                      .filter((s) => s.status === 'active')
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.customerName} — {s.planName} ({s.remainingCredits ?? 0} left)
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Meal Slot
                  </label>
                  <select
                    value={manualMealType}
                    onChange={(e) => setManualMealType(e.target.value as MealType)}
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  >
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="snacks">Snacks</option>
                    <option value="dinner">Dinner</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                >
                  Record Manual Attendance
                </button>
              </form>
            </div>
          )}

          {tab === 'menus' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Add Dish */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await handlePost(
                    `/api/owner/messes/${selectedMessId}/menu-items`,
                    newDish,
                    `Added dish "${newDish.name}" to catalog.`,
                  );
                  if (ok) setNewDish({ ...newDish, name: '' });
                }}
                className="lg:col-span-4 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-3"
              >
                <h2 className="text-base font-bold text-[#183C32]">Add Catalog Dish</h2>
                <input
                  value={newDish.name}
                  onChange={(e) => setNewDish({ ...newDish, name: e.target.value })}
                  required
                  placeholder="Dish name (e.g. Dal Fry)"
                  className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                />
                <input
                  value={newDish.category}
                  onChange={(e) =>
                    setNewDish({ ...newDish, category: e.target.value })
                  }
                  required
                  placeholder="Category"
                  className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                />
                <select
                  value={newDish.dietaryType}
                  onChange={(e) =>
                    setNewDish({ ...newDish, dietaryType: e.target.value })
                  }
                  className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                >
                  <option value="veg">Veg</option>
                  <option value="jain">Jain</option>
                  <option value="non_veg">Non-Veg</option>
                </select>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                >
                  Save Dish
                </button>
              </form>

              {/* Publish Daily Menu */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (dailyMenuForm.selectedItemIds.length === 0) {
                    setError('Select at least one dish to publish.');
                    return;
                  }
                  await handlePost(
                    `/api/owner/messes/${selectedMessId}/daily-menus`,
                    {
                      branchId: dailyMenuForm.branchId,
                      menuDate: dailyMenuForm.menuDate,
                      mealType: dailyMenuForm.mealType,
                      startTime: dailyMenuForm.startTime,
                      endTime: dailyMenuForm.endTime,
                      itemIds: dailyMenuForm.selectedItemIds,
                    },
                    `Published ${dailyMenuForm.mealType} menu for ${dailyMenuForm.menuDate}.`,
                  );
                }}
                className="lg:col-span-4 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-3"
              >
                <h2 className="text-base font-bold text-[#183C32]">
                  Publish Daily Menu
                </h2>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={dailyMenuForm.menuDate}
                    onChange={(e) =>
                      setDailyMenuForm({ ...dailyMenuForm, menuDate: e.target.value })
                    }
                    className="border border-[#E2DDD0] rounded-lg px-2.5 py-2 text-xs bg-[#FAF8F2]"
                  />
                  <select
                    value={dailyMenuForm.mealType}
                    onChange={(e) =>
                      setDailyMenuForm({
                        ...dailyMenuForm,
                        mealType: e.target.value as MealType,
                      })
                    }
                    className="border border-[#E2DDD0] rounded-lg px-2.5 py-2 text-xs bg-[#FAF8F2]"
                  >
                    <option value="breakfast">Breakfast</option>
                    <option value="lunch">Lunch</option>
                    <option value="snacks">Snacks</option>
                    <option value="dinner">Dinner</option>
                  </select>
                </div>
                <div className="max-h-36 overflow-y-auto border border-[#E2DDD0] rounded-lg p-2 space-y-1 bg-[#FAF8F2]">
                  {data.menuItems.map((item) => {
                    const checked = dailyMenuForm.selectedItemIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className="flex items-center gap-2 text-xs cursor-pointer py-0.5"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...dailyMenuForm.selectedItemIds, item.id]
                              : dailyMenuForm.selectedItemIds.filter((id) => id !== item.id);
                            setDailyMenuForm({
                              ...dailyMenuForm,
                              selectedItemIds: next,
                            });
                          }}
                        />
                        <span>{item.name}</span>
                      </label>
                    );
                  })}
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                >
                  Publish Menu
                </button>
              </form>

              {/* Create Subscription Plan */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await handlePost(
                    `/api/owner/messes/${selectedMessId}/plans`,
                    {
                      ...newPlan,
                      includedMeals: ['breakfast', 'lunch', 'snacks', 'dinner'],
                    },
                    `Created subscription plan "${newPlan.name}".`,
                  );
                  if (ok) setNewPlan({ ...newPlan, name: '' });
                }}
                className="lg:col-span-4 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-3"
              >
                <h2 className="text-base font-bold text-[#183C32]">
                  Create Subscription Plan
                </h2>
                <input
                  value={newPlan.name}
                  onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
                  required
                  placeholder="Plan name (e.g. Semester Thali)"
                  className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    value={newPlan.priceRupees}
                    onChange={(e) =>
                      setNewPlan({ ...newPlan, priceRupees: Number(e.target.value) })
                    }
                    min={50}
                    placeholder="INR"
                    className="border border-[#E2DDD0] rounded-lg px-2 py-2 text-xs bg-[#FAF8F2]"
                  />
                  <input
                    type="number"
                    value={newPlan.durationDays}
                    onChange={(e) =>
                      setNewPlan({ ...newPlan, durationDays: Number(e.target.value) })
                    }
                    min={1}
                    placeholder="Days"
                    className="border border-[#E2DDD0] rounded-lg px-2 py-2 text-xs bg-[#FAF8F2]"
                  />
                  <input
                    type="number"
                    value={newPlan.mealAllowance}
                    onChange={(e) =>
                      setNewPlan({
                        ...newPlan,
                        mealAllowance: Number(e.target.value),
                      })
                    }
                    min={1}
                    placeholder="Meals"
                    className="border border-[#E2DDD0] rounded-lg px-2 py-2 text-xs bg-[#FAF8F2]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                >
                  Create Plan
                </button>
              </form>
            </div>
          )}

          {tab === 'people' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-bold text-[#183C32]">
                  Customers ({data.customers.length})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2DDD0] text-[#5A605D]">
                        <th className="py-2 pr-3 font-medium">Member</th>
                        <th className="py-2 pr-3 font-medium">Room / Code</th>
                        <th className="py-2 pr-3 font-medium">Diet</th>
                        <th className="py-2 text-right font-medium">Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE7DA]">
                      {data.customers.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-[#183C32]">{c.fullName}</div>
                            <div className="text-[#5A605D]">{c.phone}</div>
                          </td>
                          <td className="py-2.5 pr-3 font-mono">{c.roomOrEmpCode || '—'}</td>
                          <td className="py-2.5 pr-3 capitalize">{c.dietaryPreference}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {formatINR(c.outstandingPaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await handlePost(
                      `/api/owner/messes/${selectedMessId}/customers`,
                      newCust,
                      `Added customer "${newCust.fullName}".`,
                    );
                    if (ok)
                      setNewCust({
                        ...newCust,
                        fullName: '',
                        phone: '',
                        email: '',
                        roomOrEmpCode: '',
                      });
                  }}
                  className="bg-white border border-[#E2DDD0] rounded-2xl p-5 space-y-3"
                >
                  <h3 className="text-sm font-bold text-[#183C32]">Add Customer</h3>
                  <input
                    value={newCust.fullName}
                    onChange={(e) =>
                      setNewCust({ ...newCust, fullName: e.target.value })
                    }
                    required
                    placeholder="Full Name"
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newCust.phone}
                      onChange={(e) =>
                        setNewCust({ ...newCust, phone: e.target.value })
                      }
                      required
                      placeholder="Phone"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                    <input
                      value={newCust.roomOrEmpCode}
                      onChange={(e) =>
                        setNewCust({ ...newCust, roomOrEmpCode: e.target.value })
                      }
                      placeholder="Room / Emp ID"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                  >
                    Save Customer
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await handlePost(
                      `/api/owner/messes/${selectedMessId}/staff`,
                      newStaff,
                      `Added staff "${newStaff.fullName}".`,
                    );
                    if (ok)
                      setNewStaff({
                        ...newStaff,
                        fullName: '',
                        phone: '',
                        email: '',
                      });
                  }}
                  className="bg-white border border-[#E2DDD0] rounded-2xl p-5 space-y-3"
                >
                  <h3 className="text-sm font-bold text-[#183C32]">
                    Add Staff ({data.staff.length} active)
                  </h3>
                  <input
                    value={newStaff.fullName}
                    onChange={(e) =>
                      setNewStaff({ ...newStaff, fullName: e.target.value })
                    }
                    required
                    placeholder="Staff Name"
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newStaff.phone}
                      onChange={(e) =>
                        setNewStaff({ ...newStaff, phone: e.target.value })
                      }
                      required
                      placeholder="Phone"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                    <input
                      type="email"
                      value={newStaff.email}
                      onChange={(e) =>
                        setNewStaff({ ...newStaff, email: e.target.value })
                      }
                      required
                      placeholder="Email"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                  >
                    Add Staff Member
                  </button>
                </form>
              </div>
            </div>
          )}

          {tab === 'finance' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-bold text-[#183C32]">
                  Expense Ledger ({formatINR(data.metrics.expensePaise)})
                </h2>
                <div className="divide-y divide-[#ECE7DA]">
                  {data.expenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[#183C32]">{exp.title}</div>
                        <div className="text-[#5A605D] capitalize">
                          {exp.category.replace('_', ' ')} · {exp.expenseDate}
                        </div>
                      </div>
                      <div className="font-mono font-semibold text-[#183C32] tabular-nums">
                        {formatINR(exp.amountPaise)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-6 space-y-6">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await handlePost(
                      `/api/owner/messes/${selectedMessId}/expenses`,
                      newExpense,
                      `Recorded expense "${newExpense.title}".`,
                    );
                    if (ok)
                      setNewExpense({ ...newExpense, title: '', vendorName: '' });
                  }}
                  className="bg-white border border-[#E2DDD0] rounded-2xl p-5 space-y-3"
                >
                  <h3 className="text-sm font-bold text-[#183C32]">Record Expense</h3>
                  <input
                    value={newExpense.title}
                    onChange={(e) =>
                      setNewExpense({ ...newExpense, title: e.target.value })
                    }
                    required
                    placeholder="Expense title (e.g. Fresh Vegetables)"
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={newExpense.category}
                      onChange={(e) =>
                        setNewExpense({
                          ...newExpense,
                          category: e.target.value as ExpenseCategory,
                        })
                      }
                      className="border border-[#E2DDD0] rounded-lg px-2 py-2 text-xs bg-[#FAF8F2]"
                    >
                      <option value="groceries">Groceries</option>
                      <option value="dairy">Dairy</option>
                      <option value="gas_utilities">Gas &amp; Utilities</option>
                      <option value="staff_salary">Staff Salary</option>
                      <option value="rent">Rent</option>
                      <option value="maintenance">Maintenance</option>
                    </select>
                    <input
                      type="number"
                      value={newExpense.amountRupees}
                      onChange={(e) =>
                        setNewExpense({
                          ...newExpense,
                          amountRupees: Number(e.target.value),
                        })
                      }
                      min={1}
                      placeholder="INR"
                      className="border border-[#E2DDD0] rounded-lg px-2 py-2 text-xs bg-[#FAF8F2]"
                    />
                    <input
                      type="date"
                      value={newExpense.expenseDate}
                      onChange={(e) =>
                        setNewExpense({
                          ...newExpense,
                          expenseDate: e.target.value,
                        })
                      }
                      className="border border-[#E2DDD0] rounded-lg px-2 py-2 text-xs bg-[#FAF8F2]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                  >
                    Add Expense
                  </button>
                </form>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await handlePost(
                      `/api/owner/messes/${selectedMessId}/branches`,
                      newBranch,
                      `Added branch "${newBranch.name}".`,
                    );
                    if (ok)
                      setNewBranch({
                        name: '',
                        code: '',
                        address: '',
                        city: '',
                        phone: '',
                      });
                  }}
                  className="bg-white border border-[#E2DDD0] rounded-2xl p-5 space-y-3"
                >
                  <h3 className="text-sm font-bold text-[#183C32]">
                    Add Branch ({data.branches.length} active)
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={newBranch.name}
                      onChange={(e) =>
                        setNewBranch({ ...newBranch, name: e.target.value })
                      }
                      required
                      placeholder="Branch Name"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                    <input
                      value={newBranch.code}
                      onChange={(e) =>
                        setNewBranch({ ...newBranch, code: e.target.value })
                      }
                      required
                      placeholder="Code (e.g. BR-03)"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                    <input
                      value={newBranch.city}
                      onChange={(e) =>
                        setNewBranch({ ...newBranch, city: e.target.value })
                      }
                      required
                      placeholder="City"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                    <input
                      value={newBranch.phone}
                      onChange={(e) =>
                        setNewBranch({ ...newBranch, phone: e.target.value })
                      }
                      required
                      placeholder="Phone"
                      className="border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                    />
                  </div>
                  <input
                    value={newBranch.address}
                    onChange={(e) =>
                      setNewBranch({ ...newBranch, address: e.target.value })
                    }
                    required
                    placeholder="Street Address"
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-xs bg-[#FAF8F2]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                  >
                    Create Branch
                  </button>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
