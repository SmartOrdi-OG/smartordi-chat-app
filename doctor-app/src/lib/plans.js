// Mirrors vendor/staff-accounts.js's own PLAN_FEATURES/getPlan() --
// patientLimit/uploadMaxBytes aren't enforced anywhere in doctor-app yet
// (no patient-count cap or upload-size check has been ported), so only the
// display fields (label/price/billingPeriod/bullets) are actually used here
// so far; kept alongside the others anyway for parity with the vendor
// source, in case a later phase needs them.
export const PLAN_FEATURES = {
  standard: {
    label: 'Standard', price: '€149', billingPeriod: 'Monat',
    patientLimit: 250, uploadMaxBytes: 8 * 1024 * 1024,
    bullets: ['Ärzte & Sekretär/innen: unbegrenzt', 'Bis 250 Patienten', 'Chat, Kartei, Rezept & Impfpass', 'Uploads bis 8 MB'],
  },
  enterprise: {
    label: 'Enterprise', price: '€349', billingPeriod: 'Monat',
    patientLimit: null, uploadMaxBytes: 25 * 1024 * 1024,
    bullets: ['Ärzte & Sekretär/innen: unbegrenzt', 'Unbegrenzte Patienten', 'Alles in Standard', 'Uploads bis 25 MB'],
  },
  enterprise_annual: {
    label: 'Enterprise (jährlich)', price: '€3.490', billingPeriod: 'Jahr',
    patientLimit: null, uploadMaxBytes: 25 * 1024 * 1024,
    bullets: ['Ärzte & Sekretär/innen: unbegrenzt', 'Unbegrenzte Patienten', 'Alles in Enterprise', '2 Monate gratis (jährliche Abrechnung)'],
  },
};

export function getPlanKey(practice) {
  const p = practice?.plan;
  return PLAN_FEATURES[p] ? p : 'standard';
}

// supabase/phase87_pilot_90_day_lock.sql's own hasActiveStripeSubscription()
// equivalent -- a practice with an existing (non-cancelled) subscription
// must go through the Billing Portal to change price (one subscription,
// updated in place), while a brand-new subscriber goes through Checkout.
export function hasActiveStripeSubscription(practice) {
  return !!practice?.stripe_subscription_id
    && practice.subscription_status !== 'canceled'
    && practice.subscription_status !== 'incomplete_expired';
}
