import { sb } from './supabase';

// Mirrors secretary-app/src/lib/staffAuth.js (itself mirroring login.html's
// doLogin()) -- real Supabase Auth, same staff_profiles lookup. This app is
// only ever reached by an 'arzt' profile (login.html's redirect already
// routes by role), but doesn't hard-fail on a different role here: that
// split lives in the routing, not in a second check duplicating it.
export async function staffSignIn(email, password) {
  const { data: signInData, error: signInError } = await sb.auth.signInWithPassword({ email, password });
  if (signInError || !signInData.user) {
    const notConfirmed = signInError && (signInError.code === 'email_not_confirmed' || /email not confirmed/i.test(signInError.message || ''));
    return {
      ok: false,
      error: notConfirmed
        ? 'Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse über den Link, den wir Ihnen gesendet haben.'
        : 'Falsche E-Mail oder Passwort.',
    };
  }
  const profile = await fetchStaffProfile(signInData.user.id);
  if (!profile) {
    await sb.auth.signOut();
    return { ok: false, error: 'Kein Praxisprofil für dieses Konto gefunden.' };
  }
  return { ok: true, profile };
}

export async function staffSignOut() {
  await sb.auth.signOut();
  // login.html's own stale-session guard (vendor/staff-accounts.js's
  // guardAgainstStaleLoginSession()) reads this legacy flag on every load.
  // Learned the hard way in secretary-app (real user report, 2026-11-12):
  // leaving it behind after signOut() makes that guard mistake an
  // intentional logout for an expired session the moment it sends the
  // browser back to /login. doctor.html's own doctorLogout() already
  // clears it for the same reason.
  sessionStorage.removeItem('smartordi_user');
}

export async function fetchStaffProfile(userId) {
  const { data, error } = await sb.from('staff_profiles').select('*').eq('id', userId).single();
  if (error || !data) return null;
  return {
    id: data.id,
    role: data.role,
    fullName: data.full_name,
    isAdmin: !!data.is_admin,
    fach: data.fach || null,
    stempelDataUrl: data.stempel_data_url || '',
    sigDataUrl: data.sig_data_url || '',
  };
}

// RLS already scopes `staff_profiles`/`practices` to the caller's own
// practice (current_practice_id()), same transparent-filtering pattern the
// rest of the app relies on -- no practice_id needs to be known up front.
export async function fetchPracticeSettings() {
  const { data, error } = await sb.from('practices').select('*').limit(1).maybeSingle();
  if (error) {
    console.error('fetchPracticeSettings failed', error);
    return null;
  }
  return data || null;
}

// Mirrors saveSinglePracticeField() -- one column at a time, same pattern
// secretary-app's own lib/onlineBookingData.js/workingHoursData.js already
// use for other single practices fields.
export async function updatePracticeField(practiceId, field, value) {
  const { error } = await sb.from('practices').update({ [field]: value }).eq('id', practiceId);
  if (error) {
    console.error('updatePracticeField failed', error);
    throw error;
  }
}

// Colleague roster for the "Patient weiterleiten" quick-picker (chat
// overview) -- every other 'arzt' at this practice (RLS already scopes
// staff_profiles to the caller's own practice_id), excluding the caller.
export async function listColleagueDoctors(excludeId) {
  const { data, error } = await sb.from('staff_profiles').select('id,full_name,fach')
    .eq('role', 'arzt').neq('id', excludeId).order('full_name');
  if (error) {
    console.error('listColleagueDoctors failed', error);
    return [];
  }
  return (data || []).map((p) => ({ id: p.id, fullName: p.full_name, fach: p.fach || null }));
}

// On load, Supabase Auth itself persists the session (localStorage) --
// this just re-resolves the real staff_profiles row for whatever session
// comes back, mirroring login.html's own post-sign-in lookup.
export async function restoreStaffSession() {
  const { data } = await sb.auth.getSession();
  const user = data && data.session && data.session.user;
  if (!user) return null;
  const profile = await fetchStaffProfile(user.id);
  if (!profile) return null;
  return profile;
}
