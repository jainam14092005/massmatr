import type { MealType, SupportedLanguage } from '../shared-types/index.ts';

/**
 * Format integer minor-unit INR paise into human-readable INR currency string.
 * Never uses floating-point arithmetic for stored money.
 */
export function formatINR(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(rupees);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

/**
 * Return current date string (YYYY-MM-DD) in Asia/Kolkata timezone.
 */
export function getTodayIST(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Return current HH:MM in Asia/Kolkata timezone.
 */
export function getNowTimeIST(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return formatter.format(date);
}

export function addDaysIST(baseYmd: string, days: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getActiveOrNextMeal(nowHm: string = getNowTimeIST()): {
  mealType: MealType;
  label: string;
  window: string;
  isOpenNow: boolean;
} {
  if (nowHm <= '09:30') {
    return {
      mealType: 'breakfast',
      label: 'Breakfast',
      window: '07:30 – 09:30 IST',
      isOpenNow: nowHm >= '07:00',
    };
  }
  if (nowHm <= '14:30') {
    return {
      mealType: 'lunch',
      label: 'Lunch',
      window: '12:00 – 14:30 IST',
      isOpenNow: nowHm >= '11:30',
    };
  }
  if (nowHm <= '18:00') {
    return {
      mealType: 'snacks',
      label: 'Evening Snacks',
      window: '16:30 – 18:00 IST',
      isOpenNow: nowHm >= '16:00',
    };
  }
  return {
    mealType: 'dinner',
    label: 'Dinner',
    window: '19:30 – 21:45 IST',
    isOpenNow: nowHm >= '19:00' && nowHm <= '22:00',
  };
}

export const I18N_LABELS: Record<
  SupportedLanguage,
  {
    tagline: string;
    todaysMenu: string;
    mealPass: string;
    subscriptions: string;
    creditsRemaining: string;
    breakfast: string;
    lunch: string;
    snacks: string;
    dinner: string;
  }
> = {
  en: {
    tagline: 'Smart Meals. Simple Management.',
    todaysMenu: "Today's Menu",
    mealPass: 'QR Meal Pass',
    subscriptions: 'Meal Plans',
    creditsRemaining: 'Credits Remaining',
    breakfast: 'Breakfast',
    lunch: 'Lunch',
    snacks: 'Evening Snacks',
    dinner: 'Dinner',
  },
  hi: {
    tagline: 'स्मार्ट भोजन। सरल प्रबंधन।',
    todaysMenu: 'आज का मेन्यू',
    mealPass: 'QR मील पास',
    subscriptions: 'सदस्यता प्लान',
    creditsRemaining: 'शेष मील क्रेडिट',
    breakfast: 'नाश्ता',
    lunch: 'दोपहर का भोजन',
    snacks: 'शाम का नाश्ता',
    dinner: 'रात का भोजन',
  },
  gu: {
    tagline: 'સ્માર્ટ ભોજન. સરળ સંચાલન.',
    todaysMenu: 'આજનું મેનૂ',
    mealPass: 'QR મીલ પાસ',
    subscriptions: 'સબ્સ્ક્રિપ્શન પ્લાન',
    creditsRemaining: 'બાકી મીલ ક્રેડિટ',
    breakfast: 'સવારનો નાસ્તો',
    lunch: 'બપોરનું ભોજન',
    snacks: 'સાંજનો નાસ્તો',
    dinner: 'રાત્રિભોજન',
  },
};
