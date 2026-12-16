import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysIST,
  formatINR,
  getActiveOrNextMeal,
  rupeesToPaise,
} from '../packages/shared-utils/index.ts';
import {
  createSubscriptionPlanSchema,
  updateProfileSchema,
} from '../packages/shared-validation/index.ts';
import { signQrToken, verifyQrToken } from '../src/lib/qr-crypto.ts';

test('INR minor-unit paise formatting avoids floating-point drift', () => {
  assert.equal(rupeesToPaise(2950), 295000);
  assert.equal(rupeesToPaise(19.99), 1999);
  assert.match(formatINR(380000), /3,800/);
  assert.match(formatINR(149950), /1,499\.5/);
});

test('IST date arithmetic and meal windows resolve accurately', () => {
  assert.equal(addDaysIST('2026-02-27', 3), '2026-03-02');
  assert.equal(getActiveOrNextMeal('08:15').mealType, 'breakfast');
  assert.equal(getActiveOrNextMeal('13:00').mealType, 'lunch');
  assert.equal(getActiveOrNextMeal('17:10').mealType, 'snacks');
  assert.equal(getActiveOrNextMeal('20:30').mealType, 'dinner');
});

test('QR token signing, tamper detection, and expiration enforcement', () => {
  const { payload } = signQrToken({
    passId: '11111111-1111-1111-1111-111111111111',
    messId: '22222222-2222-2222-2222-222222222222',
    branchId: '33333333-3333-3333-3333-333333333333',
    customerId: '44444444-4444-4444-4444-444444444444',
    subscriptionId: '55555555-5555-5555-5555-555555555555',
    mealType: 'lunch',
    nonce: 'abc123nonce',
    exp: Date.now() + 60_000,
  });

  const valid = verifyQrToken(payload);
  assert.equal(valid.valid, true);
  assert.equal(valid.claims?.mealType, 'lunch');

  // Tamper signature
  const tampered = `${payload.slice(0, -4)}XXXX`;
  const rejected = verifyQrToken(tampered);
  assert.equal(rejected.valid, false);

  // Expired token
  const { payload: expiredPayload } = signQrToken({
    passId: '11111111-1111-1111-1111-111111111111',
    messId: '22222222-2222-2222-2222-222222222222',
    branchId: '33333333-3333-3333-3333-333333333333',
    customerId: '44444444-4444-4444-4444-444444444444',
    subscriptionId: '55555555-5555-5555-5555-555555555555',
    mealType: 'dinner',
    nonce: 'expirednonce',
    exp: Date.now() - 1000,
  });
  const expiredCheck = verifyQrToken(expiredPayload);
  assert.equal(expiredCheck.valid, false);
});

test('Zod validation schemas enforce strict input invariants', () => {
  const badPlan = createSubscriptionPlanSchema.safeParse({
    name: 'Invalid Plan',
    cadence: 'monthly',
    durationDays: 30,
    priceRupees: -100,
    mealAllowance: 60,
    includedMeals: ['lunch'],
  });
  assert.equal(badPlan.success, false);

  const goodProfile = updateProfileSchema.safeParse({
    fullName: 'Aarav Mehta',
    phone: '+919825012345',
    preferredLanguage: 'gu',
  });
  assert.equal(goodProfile.success, true);
});
