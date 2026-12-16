import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  PauseCircle,
  PlayCircle,
  QrCode,
  RefreshCw,
  Utensils,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import {
  I18N_LABELS,
  formatINR,
  getActiveOrNextMeal,
} from '../../../packages/shared-utils/index.ts';
import type {
  AuthSessionContext,
  MealType,
  SupportedLanguage,
} from '../../../packages/shared-types/index.ts';
import type { PublicCatalogData } from '../PublicCatalogView.tsx';
import {
  EmptyState,
  LoadingRows,
  MealImageFrame,
  StatTile,
  StatusText,
} from '../../components/UiPrimitives.tsx';

interface CustomerDashboardPayload {
  todayIST: string;
  customerProfiles: Array<{
    id: string;
    messId: string;
    messName: string;
    branchId: string;
    branchName: string;
    fullName: string;
    phone: string;
    roomOrEmpCode: string | null;
    dietaryPreference: string;
    outstandingPaise: number;
  }>;
  subscriptions: Array<{
    id: string;
    messId: string;
    branchId: string;
    customerId: string;
    planId: string;
    planName: string;
    cadence: string;
    includedMeals: string[];
    maxPauseDays: number;
    startDate: string;
    endDate: string;
    pricePaise: number;
    status: string;
    mealAllowance: number;
    pauseDaysUsed: number;
    totalCredits: number | null;
    usedCredits: number | null;
    remainingCredits: number | null;
  }>;
  attendanceHistory: Array<{
    id: string;
    attendanceDate: string;
    mealType: string;
    verificationMethod: string;
    creditsDeducted: number;
    checkedInAt: string;
    branchName: string;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    totalPaise: number;
    paidPaise: number;
    status: string;
    dueDate: string;
  }>;
  payments: Array<{
    id: string;
    amountPaise: number;
    status: string;
    gateway: string;
    razorpayPaymentId: string | null;
    createdAt: string;
  }>;
  announcements: Array<{
    id: string;
    title: string;
    message: string;
  }>;
  tickets: Array<{
    id: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    resolutionNotes: string | null;
    createdAt: string;
  }>;
  menus: Array<PublicCatalogData['todaysMenus'][number] & { menuDate: string }>;
}

type CustomerTab = 'home' | 'qr' | 'menu' | 'plans' | 'billing' | 'profile';

export function CustomerPortal({
  session,
  catalog,
  onRefreshSession,
  onSendQrToScanner,
}: {
  session: AuthSessionContext;
  catalog: PublicCatalogData | null;
  onRefreshSession: () => void;
  onSendQrToScanner?: (payload: string, branchId: string) => void;
}) {
  const [tab, setTab] = useState<CustomerTab>('home');
  const [data, setData] = useState<CustomerDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // QR pass state
  const [qrMealType, setQrMealType] = useState<MealType>(
    getActiveOrNextMeal().mealType,
  );
  const [qrPass, setQrPass] = useState<{
    qrPayload: string;
    expiresAt: string;
    mealType: string;
    remainingCredits: number;
  } | null>(null);
  const [qrSecondsLeft, setQrSecondsLeft] = useState<number>(0);
  const [qrBusy, setQrBusy] = useState(false);

  // Forms
  const [submittingPlanId, setSubmittingPlanId] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<'razorpay_test' | 'upi_manual'>(
    'razorpay_test',
  );
  const [profileName, setProfileName] = useState(session.profile.fullName);
  const [profilePhone, setProfilePhone] = useState(session.profile.phone || '');
  const [profileLang, setProfileLang] = useState<SupportedLanguage>(
    session.profile.preferredLanguage || 'en',
  );
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [ticketCategory, setTicketCategory] = useState<
    'billing' | 'qr_attendance' | 'menu' | 'account' | 'technical'
  >('menu');

  const labels = I18N_LABELS[profileLang] || I18N_LABELS.en;
  const nextMeal = getActiveOrNextMeal();

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/customer/dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load dashboard');
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  useEffect(() => {
    if (!qrPass) return;
    const tick = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(qrPass.expiresAt).getTime() - Date.now()) / 1000),
      );
      setQrSecondsLeft(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [qrPass]);

  const activeSub =
    data?.subscriptions.find((s) => s.status === 'active') ||
    data?.subscriptions[0] ||
    null;

  const primaryCustomer = data?.customerProfiles[0] || null;

  const handleGenerateQr = async () => {
    if (!activeSub) return;
    setQrBusy(true);
    setError(null);
    try {
      const res = await authFetch('/api/customer/qr-pass', {
        method: 'POST',
        body: JSON.stringify({
          subscriptionId: activeSub.id,
          mealType: qrMealType,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to issue QR pass');
      setQrPass(json);
      setNotice('Short-lived signed QR pass generated (valid 120 seconds).');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'QR error');
    } finally {
      setQrBusy(false);
    }
  };

  const handleSubscribe = async (plan: NonNullable<PublicCatalogData>['plans'][0]) => {
    const branchId =
      plan.branchId ||
      catalog?.branches.find((b) => b.messId === plan.messId)?.id;
    if (!branchId) {
      setError('No active branch available for this plan.');
      return;
    }
    setSubmittingPlanId(plan.id);
    setError(null);
    try {
      const res = await authFetch('/api/customer/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          messId: plan.messId,
          branchId,
          planId: plan.id,
          paymentMethod: payMethod,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Subscription failed');
      setNotice(
        `Subscribed to ${plan.name}. Invoice ${json.invoice?.invoiceNumber} created.`,
      );
      await loadDashboard();
      onRefreshSession();
      setTab('home');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Subscription failed');
    } finally {
      setSubmittingPlanId(null);
    }
  };

  const handleTogglePause = async () => {
    if (!activeSub) return;
    setError(null);
    try {
      const res = await authFetch(
        `/api/customer/subscriptions/${activeSub.id}/toggle-pause`,
        { method: 'POST' },
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not update status');
      setNotice(`Subscription status changed to ${json.subscription.status}.`);
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const handlePayInvoice = async (invoiceId: string) => {
    setError(null);
    try {
      const res = await authFetch(`/api/customer/invoices/${invoiceId}/pay`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Payment failed');
      setNotice(`Invoice ${json.invoice.invoiceNumber} marked paid.`);
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profileName,
          phone: profilePhone,
          preferredLanguage: profileLang,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Profile update failed');
      setNotice('Profile and language preferences saved.');
      onRefreshSession();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Profile update failed');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await authFetch('/api/customer/tickets', {
        method: 'POST',
        body: JSON.stringify({
          messId: primaryCustomer?.messId ?? null,
          subject: ticketSubject,
          description: ticketDesc,
          category: ticketCategory,
          priority: 'medium',
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Ticket submission failed');
      setTicketSubject('');
      setTicketDesc('');
      setNotice('Support ticket submitted to the platform team.');
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ticket error');
    }
  };

  const navItems: Array<{ id: CustomerTab; label: string }> = [
    { id: 'home', label: 'Dashboard' },
    { id: 'qr', label: labels.mealPass },
    { id: 'menu', label: labels.todaysMenu },
    { id: 'plans', label: labels.subscriptions },
    { id: 'billing', label: 'Bills & History' },
    { id: 'profile', label: 'Profile & Help' },
  ];

  return (
    <div className="space-y-6 pb-20 md:pb-8">
      {/* Sub-navigation bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white border border-[#E2DDD0] rounded-xl p-4">
        <div>
          <div className="text-xs text-[#5A605D]">
            Customer App · {primaryCustomer ? `${primaryCustomer.messName} (${primaryCustomer.branchName})` : 'Browse & Subscribe'}
          </div>
          <h1 className="text-lg font-bold text-[#183C32]">
            Welcome, {session.profile.fullName}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F6F3EA] rounded-lg border border-[#E2DDD0]">
          {navItems.map((item) => (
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
        <div className="bg-[#FDF2F2] border border-[#E6B8B8] text-[#8E2424] rounded-xl px-4 py-3 text-sm">
          {error}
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

      {loading ? (
        <LoadingRows rows={5} />
      ) : (
        <>
          {tab === 'home' && (
            <div className="space-y-6">
              {!activeSub ? (
                <EmptyState
                  title="No active meal subscription yet"
                  description="Choose a daily, weekly, or monthly meal plan to unlock your signed QR meal pass and track meal credits."
                  actionLabel="Browse Meal Plans"
                  onAction={() => setTab('plans')}
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatTile
                      label={labels.creditsRemaining}
                      value={`${activeSub.remainingCredits ?? 0} / ${activeSub.totalCredits ?? activeSub.mealAllowance}`}
                      hint={`${activeSub.usedCredits ?? 0} meals redeemed`}
                    />
                    <StatTile
                      label="Active Plan"
                      value={activeSub.planName}
                      hint={`Expires ${activeSub.endDate}`}
                    />
                    <StatTile
                      label="Next Meal Timing"
                      value={nextMeal.label}
                      hint={nextMeal.window}
                    />
                    <StatTile
                      label="Outstanding Balance"
                      value={formatINR(primaryCustomer?.outstandingPaise ?? 0)}
                      hint={
                        primaryCustomer?.outstandingPaise
                          ? 'Payment pending'
                          : 'All dues settled'
                      }
                    />
                  </div>

                  {/* Active Subscription Actions */}
                  <div className="bg-white border border-[#E2DDD0] rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#5A605D]">
                        <StatusText status={activeSub.status} />
                        <span aria-hidden="true">·</span>
                        <span>
                          Pause days used: {activeSub.pauseDaysUsed} / {activeSub.maxPauseDays}
                        </span>
                      </div>
                      <h2 className="mt-1 text-base font-bold text-[#183C32]">
                        {activeSub.planName} ({formatINR(activeSub.pricePaise)})
                      </h2>
                      <p className="mt-0.5 text-xs text-[#5A605D] capitalize">
                        Included: {activeSub.includedMeals.join(', ')} · Valid {activeSub.startDate} to {activeSub.endDate}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleTogglePause}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E2DDD0] text-xs font-semibold text-[#292D2B] hover:bg-[#F6F3EA] cursor-pointer"
                      >
                        {activeSub.status === 'paused' ? (
                          <>
                            <PlayCircle className="w-4 h-4 text-[#183C32]" />
                            Resume Plan
                          </>
                        ) : (
                          <>
                            <PauseCircle className="w-4 h-4 text-[#9A5B13]" />
                            Pause Plan
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTab('qr');
                          void handleGenerateQr();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] cursor-pointer"
                      >
                        <QrCode className="w-4 h-4" />
                        Show QR Meal Pass
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* Announcements */}
              {data?.announcements && data.announcements.length > 0 ? (
                <div className="bg-[#FAF8F2] border border-[#E2DDD0] rounded-xl p-5">
                  <div className="text-xs font-semibold text-[#183C32]">Mess Noticeboard</div>
                  {data.announcements.map((a) => (
                    <div key={a.id} className="mt-2">
                      <div className="text-sm font-semibold text-[#292D2B]">{a.title}</div>
                      <p className="text-xs text-[#5A605D] mt-0.5">{a.message}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Today's Menus Preview */}
              <div className="bg-white border border-[#E2DDD0] rounded-xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-[#183C32]">
                    {labels.todaysMenu} ({data?.todayIST})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('menu')}
                    className="text-xs font-semibold text-[#183C32] hover:underline cursor-pointer"
                  >
                    View Weekly Schedule
                  </button>
                </div>

                {!data?.menus || data.menus.length === 0 ? (
                  <p className="text-sm text-[#5A605D]">
                    Menu updates will appear once your branch publishes today&apos;s dishes.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {data.menus
                      .filter((m) => m.menuDate === data.todayIST)
                      .map((m) => (
                        <div
                          key={m.id}
                          className="border border-[#ECE7DA] rounded-xl p-4 bg-[#FAF8F2]"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-[#183C32] capitalize">
                              {m.mealType}
                            </span>
                            <span className="text-xs text-[#5A605D] tabular-nums">
                              {m.startTime} – {m.endTime} IST
                            </span>
                          </div>
                          <ul className="mt-2.5 space-y-1 text-xs text-[#292D2B]">
                            {m.items.map((i) => (
                              <li key={i.name} className="flex items-center justify-between">
                                <span>{i.name}</span>
                                <span className="text-[#5A605D] capitalize">{i.dietaryType}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'qr' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-[#183C32]">Signed QR Meal Pass</h2>
                  <p className="mt-1 text-xs text-[#5A605D]">
                    Tokens are cryptographically signed on the server with a 120-second expiry
                    and single-use nonce to block screenshots and duplicate check-ins.
                  </p>
                </div>

                {!activeSub ? (
                  <EmptyState
                    title="Active subscription required"
                    description="Subscribe to a meal plan first to generate your counter QR pass."
                    actionLabel="View Meal Plans"
                    onAction={() => setTab('plans')}
                  />
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#5A605D] mb-2">
                        Select Meal Slot
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(['breakfast', 'lunch', 'snacks', 'dinner'] as const).map((meal) => (
                          <button
                            key={meal}
                            type="button"
                            onClick={() => setQrMealType(meal)}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                              qrMealType === meal
                                ? 'bg-[#183C32] text-[#F6F3EA] border-[#183C32]'
                                : 'bg-[#FAF8F2] text-[#292D2B] border-[#E2DDD0]'
                            }`}
                          >
                            {meal}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={qrBusy}
                      onClick={handleGenerateQr}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#183C32] text-[#F6F3EA] text-sm font-semibold hover:bg-[#112C24] disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${qrBusy ? 'animate-spin' : ''}`} />
                      {qrPass ? 'Refresh Signed QR Pass' : 'Generate QR Meal Pass'}
                    </button>
                  </>
                )}
              </div>

              <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                {qrPass ? (
                  <>
                    <div className="p-4 bg-white border border-[#E2DDD0] rounded-2xl">
                      <QRCodeSVG
                        value={qrPass.qrPayload}
                        size={200}
                        fgColor="#183C32"
                        bgColor="#FFFFFF"
                        level="M"
                      />
                    </div>
                    <div className="mt-4 flex items-center gap-2 text-sm font-semibold text-[#183C32] capitalize">
                      <Clock className="w-4 h-4" />
                      <span>
                        {qrPass.mealType} Pass ·{' '}
                        {qrSecondsLeft > 0
                          ? `Expires in ${qrSecondsLeft}s`
                          : 'Expired — tap Refresh'}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[#5A605D] tabular-nums">
                      Remaining credits: {qrPass.remainingCredits}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(qrPass.qrPayload);
                          setNotice('Signed QR payload copied to clipboard.');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2DDD0] text-xs font-medium text-[#292D2B] hover:bg-[#F6F3EA] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy Token
                      </button>
                      {onSendQrToScanner && activeSub ? (
                        <button
                          type="button"
                          onClick={() =>
                            onSendQrToScanner(qrPass.qrPayload, activeSub.branchId)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E5A65C] text-[#183C32] text-xs font-semibold hover:opacity-90 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Test Scan in Staff Console
                        </button>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <div className="py-10 text-[#5A605D] space-y-2">
                    <QrCode className="w-10 h-10 mx-auto text-[#A4B88B]" />
                    <div className="text-sm font-medium text-[#183C32]">
                      Ready to generate your live meal token
                    </div>
                    <p className="text-xs max-w-xs mx-auto">
                      Select a meal slot on the left and tap Generate QR Meal Pass.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'menu' && (
            <div className="bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-6">
              <div>
                <h2 className="text-lg font-bold text-[#183C32]">
                  Today &amp; Upcoming Dining Schedule
                </h2>
                <p className="text-xs text-[#5A605D]">
                  Published directly by your branch manager.
                </p>
              </div>
              {!data?.menus || data.menus.length === 0 ? (
                <EmptyState
                  title="No published branch menus"
                  description="Once you subscribe to a mess branch, its daily and weekly dishes appear here."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.menus.map((m) => (
                    <div
                      key={m.id}
                      className="border border-[#E2DDD0] rounded-xl overflow-hidden bg-[#FAF8F2]"
                    >
                      <div className="p-4 border-b border-[#E2DDD0] bg-white flex items-center justify-between">
                        <div>
                          <div className="text-xs text-[#5A605D] tabular-nums">
                            {m.menuDate}
                          </div>
                          <div className="text-sm font-bold text-[#183C32] capitalize">
                            {m.mealType}
                          </div>
                        </div>
                        <div className="text-xs font-mono text-[#5A605D] tabular-nums">
                          {m.startTime}–{m.endTime}
                        </div>
                      </div>
                      <div className="p-4 space-y-3">
                        {m.items.map((item) => (
                          <div key={item.name} className="flex items-start gap-3">
                            {item.imageUrl ? (
                              <MealImageFrame
                                src={item.imageUrl}
                                alt={item.name}
                                title={item.name}
                                className="w-14 h-14 rounded-lg shrink-0"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-lg bg-[#ECE7DA] flex items-center justify-center shrink-0">
                                <Utensils className="w-5 h-5 text-[#183C32]" />
                              </div>
                            )}
                            <div>
                              <div className="text-sm font-semibold text-[#183C32]">
                                {item.name}
                              </div>
                              <div className="text-xs text-[#5A605D] capitalize">
                                {item.category} · {item.dietaryType}
                                {item.calories ? ` · ${item.calories} kcal` : ''}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'plans' && (
            <div className="space-y-5">
              <div className="bg-white border border-[#E2DDD0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#183C32]">
                    Choose a Mess Subscription
                  </h2>
                  <p className="text-xs text-[#5A605D]">
                    Prices are calculated and verified on the server in INR.
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#5A605D] font-medium">Checkout Mode:</span>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as 'razorpay_test' | 'upi_manual')
                    }
                    className="border border-[#E2DDD0] rounded-lg px-3 py-1.5 bg-[#FAF8F2] text-[#292D2B]"
                  >
                    <option value="razorpay_test">Instant Razorpay Test Capture</option>
                    <option value="upi_manual">Generate Unpaid Invoice (Pay Later)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {(catalog?.plans || []).map((plan) => {
                  const messName =
                    catalog?.messes.find((m) => m.id === plan.messId)?.name || 'Mess';
                  return (
                    <div
                      key={plan.id}
                      className="bg-white border border-[#E2DDD0] rounded-2xl p-6 flex flex-col justify-between"
                    >
                      <div>
                        <div className="text-xs text-[#5A605D]">
                          {messName} · <span className="capitalize">{plan.cadence}</span>
                        </div>
                        <h3 className="mt-1.5 text-lg font-bold text-[#183C32]">
                          {plan.name}
                        </h3>
                        <div className="mt-3 text-2xl font-bold text-[#183C32] tabular-nums">
                          {formatINR(plan.pricePaise)}
                        </div>
                        <p className="mt-2 text-xs text-[#5A605D]">{plan.description}</p>
                        <div className="mt-4 pt-3 border-t border-[#ECE7DA] text-xs text-[#292D2B] space-y-1">
                          <div>{plan.mealAllowance} meal credits · {plan.durationDays} days</div>
                          <div className="capitalize">
                            Meals: {plan.includedMeals.join(', ')}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={submittingPlanId === plan.id}
                        onClick={() => handleSubscribe(plan)}
                        className="mt-6 w-full py-2.5 px-4 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] disabled:opacity-60 cursor-pointer"
                      >
                        {submittingPlanId === plan.id
                          ? 'Processing...'
                          : `Subscribe · ${formatINR(plan.pricePaise)}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'billing' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6">
                <h2 className="text-base font-bold text-[#183C32] mb-4">
                  Invoices &amp; Dues
                </h2>
                {!data?.invoices.length ? (
                  <p className="text-sm text-[#5A605D]">No invoices issued yet.</p>
                ) : (
                  <div className="divide-y divide-[#ECE7DA]">
                    {data.invoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="py-3 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="text-sm font-semibold text-[#183C32] font-mono">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-xs text-[#5A605D] tabular-nums">
                            Due {inv.dueDate} · <StatusText status={inv.status} />
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-semibold text-[#183C32] tabular-nums">
                            {formatINR(inv.totalPaise)}
                          </span>
                          {inv.status !== 'paid' ? (
                            <button
                              type="button"
                              onClick={() => handlePayInvoice(inv.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Pay Now
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6">
                <h2 className="text-base font-bold text-[#183C32] mb-4">
                  Meal Attendance Log
                </h2>
                {!data?.attendanceHistory.length ? (
                  <p className="text-sm text-[#5A605D]">No meals checked in yet.</p>
                ) : (
                  <div className="divide-y divide-[#ECE7DA]">
                    {data.attendanceHistory.map((row) => (
                      <div
                        key={row.id}
                        className="py-3 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-semibold text-[#183C32] capitalize">
                            {row.mealType} · {row.branchName}
                          </div>
                          <div className="text-[#5A605D] tabular-nums">
                            {row.attendanceDate} · Verified via {row.verificationMethod.toUpperCase()}
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-[#183C32] tabular-nums">
                          -{row.creditsDeducted} credit
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveProfile}
                className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-[#183C32]">
                  Profile &amp; Language Settings
                </h2>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Full Name
                  </label>
                  <input
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    required
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Indian Mobile Number
                  </label>
                  <input
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                    placeholder="+919825012345"
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Preferred Language (i18n Ready)
                  </label>
                  <select
                    value={profileLang}
                    onChange={(e) =>
                      setProfileLang(e.target.value as SupportedLanguage)
                    }
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  >
                    <option value="en">English</option>
                    <option value="hi">हिन्दी (Hindi)</option>
                    <option value="gu">ગુજરાતી (Gujarati)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] cursor-pointer"
                >
                  Save Profile
                </button>
              </form>

              <form
                onSubmit={handleCreateTicket}
                className="lg:col-span-6 bg-white border border-[#E2DDD0] rounded-2xl p-6 space-y-4"
              >
                <h2 className="text-base font-bold text-[#183C32]">Help &amp; Support</h2>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Category
                  </label>
                  <select
                    value={ticketCategory}
                    onChange={(e) =>
                      setTicketCategory(
                        e.target.value as
                          | 'billing'
                          | 'qr_attendance'
                          | 'menu'
                          | 'account'
                          | 'technical',
                      )
                    }
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  >
                    <option value="menu">Menu &amp; Dietary</option>
                    <option value="qr_attendance">QR Pass &amp; Attendance</option>
                    <option value="billing">Billing &amp; Invoices</option>
                    <option value="account">Account &amp; Profile</option>
                    <option value="technical">Technical Issue</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Subject
                  </label>
                  <input
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    required
                    minLength={4}
                    placeholder="Briefly describe your request"
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#5A605D] mb-1">
                    Details
                  </label>
                  <textarea
                    value={ticketDesc}
                    onChange={(e) => setTicketDesc(e.target.value)}
                    required
                    minLength={10}
                    rows={3}
                    placeholder="Share invoice number, date, or meal slot..."
                    className="w-full border border-[#E2DDD0] rounded-lg px-3 py-2 text-sm bg-[#FAF8F2]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] cursor-pointer"
                >
                  Submit Ticket
                </button>
              </form>
            </div>
          )}
        </>
      )}

      {/* Mobile Thumb-Zone Bottom Bar (<= 15% height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF8F2]/95 backdrop-blur-md border-t border-[#E2DDD0] grid grid-cols-4 h-14">
        {[
          { id: 'home' as const, label: 'Home' },
          { id: 'qr' as const, label: 'QR Pass' },
          { id: 'menu' as const, label: 'Menu' },
          { id: 'plans' as const, label: 'Plans' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex items-center justify-center text-xs font-semibold ${
              tab === item.id ? 'text-[#183C32]' : 'text-[#5A605D]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
