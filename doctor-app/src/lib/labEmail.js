// Mirrors vendor/staff-accounts.js's labInboundEmailAddress()/
// slugifyPracticeName()/ensureLabEmailToken() -- a short, readable per-
// practice inbound address (lab-<slug>-<6 hex chars>@labs.smartordi.eu) a
// lab can be given over the phone, generated once and persisted on
// practices.lab_email_token (supabase/phase24_lab_result_inbox.sql).
const LAB_INBOUND_DOMAIN = 'labs.smartordi.eu';

export function labInboundEmailAddress(token) {
  return `lab-${token}@${LAB_INBOUND_DOMAIN}`;
}

const UMLAUTS = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'ae', Ö: 'oe', Ü: 'ue', ß: 'ss' };

function slugifyPracticeName(name) {
  const transliterated = (name || '').replace(/[äöüÄÖÜß]/g, (c) => UMLAUTS[c]);
  const slug = transliterated.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '');
  return slug || 'praxis';
}

// A bare 32-hex-char token (no hyphen) is the old, longer pre-2026 format --
// one-time upgrade to the shorter, readable shape below, same as the vendor
// source.
const OLD_TOKEN_RE = /^[0-9a-f]{32}$/;

// Generates (once) and returns this practice's lab_email_token, saving it
// via the caller's own updatePracticeField-backed saveField. Returns the
// existing token unchanged if one's already set (and isn't the old format).
export async function ensureLabEmailToken(practice, saveField) {
  const existing = practice?.lab_email_token;
  if (existing && !OLD_TOKEN_RE.test(existing)) return existing;
  const slug = slugifyPracticeName(practice?.name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const suffixBytes = new Uint8Array(3);
    crypto.getRandomValues(suffixBytes);
    const suffix = Array.from(suffixBytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const token = `${slug}-${suffix}`;
    try {
      await saveField('lab_email_token', token);
      return token;
    } catch (e) {
      // unique_violation (23505) -- practically never, but retry with a
      // fresh random suffix rather than surface a generic save error.
      if (e?.code !== '23505') throw e;
    }
  }
  return null;
}
