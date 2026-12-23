// Mirrors doctor.html's own "Impfpreise (manual price list, shared with
// secretary.html)" -- a per-device localStorage map, not synced via
// Supabase (same storage key, so a device running both doctor.html and
// secretary.html shared one list; no behavior change here, same tradeoff).
const IMPF_PREISE_KEY = 'smartordi_impf_preise';

export function loadImpfPreise() {
  try {
    return JSON.parse(localStorage.getItem(IMPF_PREISE_KEY)) || {};
  } catch {
    return {};
  }
}

export function setVaccinePrice(vaccine, value) {
  const p = loadImpfPreise();
  p[vaccine] = value.trim();
  localStorage.setItem(IMPF_PREISE_KEY, JSON.stringify(p));
}
