import React, { useState } from 'react';
import { ArrowRight, Check, Clock, MapPin, ShieldCheck } from 'lucide-react';
import { formatINR, getActiveOrNextMeal } from '../../packages/shared-utils/index.ts';
import { MealImageFrame } from '../components/UiPrimitives.tsx';

export interface PublicCatalogData {
  todayIST: string;
  messes: Array<{
    id: string;
    name: string;
    slug: string;
    businessType: string;
    city: string;
    state: string;
  }>;
  branches: Array<{
    id: string;
    messId: string;
    name: string;
    code: string;
    address: string;
    city: string;
    breakfastWindow: string;
    lunchWindow: string;
    snacksWindow: string;
    dinnerWindow: string;
  }>;
  plans: Array<{
    id: string;
    messId: string;
    branchId: string | null;
    name: string;
    description: string | null;
    cadence: string;
    durationDays: number;
    pricePaise: number;
    mealAllowance: number;
    includedMeals: string[];
  }>;
  todaysMenus: Array<{
    id: string;
    messId: string;
    branchId: string;
    mealType: string;
    startTime: string;
    endTime: string;
    notes: string | null;
    items: Array<{
      itemId: string;
      name: string;
      description: string | null;
      category: string;
      dietaryType: string;
      calories: number | null;
      imageUrl: string | null;
    }>;
  }>;
}

export function PublicCatalogView({
  catalog,
  isSignedIn,
  onSignIn,
  onOpenCustomer,
  onOpenOwner,
}: {
  catalog: PublicCatalogData | null;
  isSignedIn: boolean;
  onSignIn: () => void;
  onOpenCustomer: () => void;
  onOpenOwner: () => void;
}) {
  const [selectedMealTab, setSelectedMealTab] = useState<string>('lunch');
  const nextMeal = getActiveOrNextMeal();

  const activeMess = catalog?.messes[0];
  const activeBranch = catalog?.branches.find((b) => b.messId === activeMess?.id);
  const filteredMenus =
    catalog?.todaysMenus.filter((m) => m.mealType === selectedMealTab) || [];

  return (
    <div className="space-y-12 pb-16">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-[#E2DDD0] rounded-2xl p-8 lg:p-10">
          <div>
            <div className="text-xs font-medium text-[#5A605D]">
              Multi-Tenant Mess SaaS · India (INR · IST)
            </div>
            <h1 className="mt-4 text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-[#183C32] leading-[1.15] text-balance">
              Smart Meals. Simple Management.
            </h1>
            <p className="mt-4 text-base text-[#464C49] leading-relaxed max-w-xl">
              Run college dining halls, hostels, tiffin kitchens, and corporate canteens from a
              single PostgreSQL-backed platform with signed QR attendance, atomic meal credits, and
              automated INR billing.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-[#ECE7DA] flex flex-wrap items-center gap-3">
            {isSignedIn ? (
              <>
                <button
                  type="button"
                  onClick={onOpenCustomer}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-sm font-semibold hover:bg-[#112C24] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Customer Pass
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenOwner}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[#183C32] text-[#183C32] text-sm font-semibold hover:bg-[#F6F3EA] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open Owner Console
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#183C32] text-[#F6F3EA] text-sm font-semibold hover:bg-[#112C24] transition-colors cursor-pointer whitespace-nowrap"
              >
                Sign In with Google to Start
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-[#E2DDD0] min-h-[300px]">
          <MealImageFrame
            src="/src/assets/images/messmate_thali_hero_1797411847654.jpg"
            alt="Wholesome Indian dining hall thali"
            title="Annapurna Dining Hall — Daily Thali"
            className="w-full h-full min-h-[300px]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#112C24]/85 via-[#112C24]/25 to-transparent flex flex-col justify-end p-6 text-[#F6F3EA]">
            <div className="text-xs font-medium text-[#A4B88B]">
              {activeMess ? `${activeMess.name} · ${activeMess.city}` : 'Featured Campus Kitchen'}
            </div>
            <div className="mt-1 text-lg font-semibold">
              Next Serving Window: {nextMeal.label} ({nextMeal.window})
            </div>
          </div>
        </div>
      </section>

      {/* 4-column Architectural Proof Strip below Hero */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2DDD0] rounded-xl p-5">
          <div className="text-xs text-[#5A605D]">Tenant Isolation</div>
          <div className="mt-1.5 text-lg font-semibold text-[#183C32]">23 PostgreSQL Tables</div>
          <div className="mt-1 text-xs text-[#6B716E]">UUID keys · Mess & branch RBAC</div>
        </div>
        <div className="bg-white border border-[#E2DDD0] rounded-xl p-5">
          <div className="text-xs text-[#5A605D]">QR Attendance</div>
          <div className="mt-1.5 text-lg font-semibold text-[#183C32]">120s Signed Tokens</div>
          <div className="mt-1 text-xs text-[#6B716E]">Replay-proof atomic deduction</div>
        </div>
        <div className="bg-white border border-[#E2DDD0] rounded-xl p-5">
          <div className="text-xs text-[#5A605D]">Financial Ledger</div>
          <div className="mt-1.5 text-lg font-semibold text-[#183C32]">Minor-Unit INR</div>
          <div className="mt-1 text-xs text-[#6B716E]">Paise integers · Zero float drift</div>
        </div>
        <div className="bg-white border border-[#E2DDD0] rounded-xl p-5">
          <div className="text-xs text-[#5A605D]">Localization Ready</div>
          <div className="mt-1.5 text-lg font-semibold text-[#183C32]">EN · HI · GU</div>
          <div className="mt-1 text-xs text-[#6B716E]">Asia/Kolkata IST meal windows</div>
        </div>
      </section>

      {/* Today's Live Menu from PostgreSQL */}
      <section className="bg-white border border-[#E2DDD0] rounded-2xl p-6 lg:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#ECE7DA]">
          <div>
            <h2 className="text-xl font-bold text-[#183C32]">
              Today&apos;s Live Menu
            </h2>
            <p className="mt-1 text-sm text-[#5A605D] flex flex-wrap items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#183C32]" />
              <span>
                {activeMess?.name || 'Annapurna Dining Hall'} · {activeBranch?.name || 'Hostel Block A Mess'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{catalog?.todayIST || 'Today IST'}</span>
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#F6F3EA] rounded-lg border border-[#E2DDD0]">
            {(['breakfast', 'lunch', 'snacks', 'dinner'] as const).map((meal) => (
              <button
                key={meal}
                type="button"
                onClick={() => setSelectedMealTab(meal)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMealTab === meal
                    ? 'bg-[#183C32] text-[#F6F3EA]'
                    : 'text-[#464C49] hover:text-[#183C32]'
                }`}
              >
                {meal}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6">
          {filteredMenus.length === 0 ? (
            <p className="text-sm text-[#5A605D]">
              No published items for this meal slot yet.
            </p>
          ) : (
            filteredMenus.map((menu) => (
              <div key={menu.id} className="space-y-4">
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#5A605D]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#183C32]">
                    <Clock className="w-3.5 h-3.5" />
                    {menu.startTime} – {menu.endTime} IST
                  </span>
                  {menu.notes ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{menu.notes}</span>
                    </>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {menu.items.map((item) => (
                    <div
                      key={item.itemId}
                      className="border border-[#E2DDD0] rounded-xl overflow-hidden bg-[#FAF8F2] flex flex-col"
                    >
                      {item.imageUrl ? (
                        <MealImageFrame
                          src={item.imageUrl}
                          alt={item.name}
                          title={item.name}
                          className="h-36 w-full"
                        />
                      ) : null}
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="text-xs text-[#5A605D] capitalize">
                            {item.category} · {item.dietaryType}
                            {item.calories ? ` · ${item.calories} kcal` : ''}
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-[#183C32]">
                            {item.name}
                          </h3>
                          {item.description ? (
                            <p className="mt-1 text-xs text-[#5A605D] leading-relaxed">
                              {item.description}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Subscription Plans */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#183C32]">Available Meal Plans</h2>
            <p className="mt-1 text-sm text-[#5A605D]">
              Server-verified INR pricing with pause protection and atomic credit tracking.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {(catalog?.plans || []).slice(0, 3).map((plan) => (
            <div
              key={plan.id}
              className="bg-white border border-[#E2DDD0] rounded-2xl p-6 flex flex-col justify-between"
            >
              <div>
                <div className="text-xs font-medium text-[#5A605D] capitalize">
                  {plan.cadence} · {plan.durationDays} days · {plan.mealAllowance} meals
                </div>
                <h3 className="mt-2 text-lg font-bold text-[#183C32]">{plan.name}</h3>
                <div className="mt-3 text-2xl font-bold text-[#183C32] tabular-nums">
                  {formatINR(plan.pricePaise)}
                </div>
                <p className="mt-2 text-xs text-[#5A605D] leading-relaxed">
                  {plan.description}
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[#292D2B]">
                  <li className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-[#183C32]" />
                    <span className="capitalize">
                      Includes: {plan.includedMeals.join(', ')}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#183C32]" />
                    <span>Signed QR check-in at counter</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                onClick={isSignedIn ? onOpenCustomer : onSignIn}
                className="mt-6 w-full py-2.5 px-4 rounded-lg bg-[#183C32] text-[#F6F3EA] text-xs font-semibold hover:bg-[#112C24] transition-colors cursor-pointer"
              >
                {isSignedIn ? 'Select in Customer App' : 'Sign In to Subscribe'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
