import { sb } from './supabase';

// Team card -- every staff member (Ärzte + Sekretär/innen) at this
// practice, RLS-scoped the same transparent way as every other table here.
// Unlike listColleagueDoctors() (patientsData/staffAuth helpers elsewhere,
// 'arzt'-only, excludes the caller), this is the full roster including the
// caller themself and any Sekretär/innen, mirroring doctor.html's own
// renderTeamCard()/loadStaffAccounts().
export async function listTeamMembers() {
  const { data, error } = await sb.from('staff_profiles').select('id,full_name,email,role,fach,is_admin').order('full_name');
  if (error) {
    console.error('listTeamMembers failed', error);
    return [];
  }
  return (data || []).map((p) => ({
    id: p.id, fullName: p.full_name, email: p.email, role: p.role, fach: p.fach || null, isAdmin: !!p.is_admin,
  }));
}

// Same 128-bit token shape as genStaffInviteToken() -- grants account
// creation to whoever holds the link, so it needs to be unguessable, not
// just unique.
function genStaffInviteToken() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return 'inv_' + hex;
}

// Mirrors updateStaffInviteLink() -- inserts a fresh invite row (practice_id
// is set by a DB trigger, see supabase/phase15_staff_practice_rls.sql) and
// returns its token for the caller to build the invite link/QR from.
export async function createStaffInvite(role, fach, invitedById) {
  const token = genStaffInviteToken();
  const { error } = await sb.from('staff_invites').insert({ token, role, fach: fach || null, invited_by: invitedById });
  if (error) {
    console.error('createStaffInvite failed', error);
    throw error;
  }
  return token;
}

// Admin-assigned alternative to the invite-link flow above (phase92):
// instead of generating a link/QR for the new colleague to self-register
// with, this creates their account outright (real Supabase Auth user +
// staff_profiles row) with a Kürzel + a ready-made temporary password,
// via the create-staff-directly Edge Function (needs the service-role key,
// which the browser never holds). Returns { username, tempPassword,
// email } on success -- both values are shown to the admin exactly once,
// same as acceptStaffInvite()'s one-time Kürzel notice.
export async function createStaffDirectly(vorname, nachname, role, fach, email) {
  const { data, error } = await sb.functions.invoke('create-staff-directly', {
    body: { vorname, nachname, role, fach: fach || null, email: email || null },
  });
  if (error || !data?.ok) {
    const err = new Error((data && data.error) || (error && error.message) || 'create_staff_directly_failed');
    err.code = data && data.error;
    throw err;
  }
  return { username: data.username, tempPassword: data.tempPassword, email: data.email };
}
