// ══ Admin-assigned staff account creation (phase92) ══
//
// Real request from the practice owner (2026-12-23): the existing invite-
// link flow (StaffInviteModal, QR code + self-chosen password) assumes the
// new colleague has their own device to open the link on. His own
// medical-lab job does it the other way round: IT tells you your Kürzel
// and hands you a ready-made temporary password, you log in with that, and
// the system then forces you to pick your own permanent password. This is
// that path -- same end result (a staff_profiles row + a real Supabase
// Auth user), just admin-driven instead of self-service.
//
// Called by doctor-app's StaffInviteModal (teamData.js's
// createStaffDirectly()) via
// sb.functions.invoke('create-staff-directly', {body:{vorname,nachname,role,fach,email}}).
//
// Email is OPTIONAL: Supabase Auth always requires one under the hood, but
// not every practice's staff necessarily has a personal e-mail of their
// own (unlike the invite-link flow, where the new colleague always
// supplies their own real one). If left blank, this mints a synthetic,
// never-delivered address from the generated Kürzel instead -- same
// synthetic-email technique create-patient-auth-user already uses for
// patients, just human-readable here since the Kürzel is already meant to
// be told to the person out loud. A synthetic-email account loses
// Supabase's e-mail-based "Passwort vergessen" flow (see login.html's
// showForgotPassword()) -- a real admin-driven password reset for that
// case still has to go through this same createUser/updateUserById path,
// not built yet, but at least the account itself isn't blocked on it.
//
// Uses the service-role key for the actual auth.admin.* calls, same
// pattern (and the same caller-JWT-first security check) as
// create-patient-auth-user -- but gated on the caller being an ADMIN
// (is_admin=true), not just any staff member, mirroring
// EinstellungenView.jsx's own `profile.isAdmin` gate on the whole Team
// section/StaffInviteModal.
//
// Required secrets (already set for create-patient-auth-user):
//   SUPABASE_SERVICE_ROLE_KEY -- Project Settings -> API -> service_role.
// SUPABASE_URL/SUPABASE_ANON_KEY are already present by default.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const PRODUCTION_ORIGIN = "https://chat.smartordiog.eu";
function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allow = origin === PRODUCTION_ORIGIN || /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)
    ? origin
    : PRODUCTION_ORIGIN;
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function genTempPassword(): string {
  // Avoids visually-ambiguous characters (0/O, 1/l/I) since this gets read
  // off a screen and typed back in by hand on a first login.
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

Deno.serve(async (req: Request) => {
  const CORS_HEADERS = corsHeadersFor(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let body: { vorname?: string; nachname?: string; role?: string; fach?: string; email?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const vorname = (body.vorname || "").trim();
  const nachname = (body.nachname || "").trim();
  const role = body.role;
  const fach = role === "arzt" ? (body.fach || null) : null;
  const email = (body.email || "").trim() || null;

  if (!vorname || !nachname) return json({ error: "missing_name" }, 400);
  if (role !== "arzt" && role !== "sekretaerin") return json({ error: "invalid_role" }, 400);
  if (email && !email.includes("@")) return json({ error: "invalid_email" }, 400);

  // Verify the CALLER is a real authenticated ADMIN staff member -- same
  // forwarded-JWT pattern as create-patient-auth-user, but additionally
  // requiring is_admin=true (StaffInviteModal's own gate for who can even
  // see this feature in the UI; enforced again here since a service-role
  // action must never trust the client alone).
  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get("Authorization") || "" } },
  });
  const { data: userData, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "not_authenticated" }, 401);
  const { data: caller, error: callerErr } = await callerClient
    .from("staff_profiles").select("id, practice_id, is_admin").eq("id", userData.user.id).maybeSingle();
  if (callerErr || !caller) return json({ error: "caller_is_not_staff" }, 403);
  if (!caller.is_admin) return json({ error: "caller_is_not_admin" }, 403);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  const { data: kuerzel, error: kuerzelErr } = await admin.rpc("suggest_staff_username", {
    p_vorname: vorname, p_nachname: nachname,
  });
  if (kuerzelErr || !kuerzel) {
    console.error("create-staff-directly: suggest_staff_username failed", kuerzelErr);
    return json({ error: "username_generation_failed" }, 500);
  }

  const finalEmail = email || `${String(kuerzel).toLowerCase()}@staff.smartordiog.eu`;
  const tempPassword = genTempPassword();

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: finalEmail,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { vorname, nachname, role },
  });
  if (createErr || !created?.user) {
    console.error("create-staff-directly: createUser failed", createErr);
    const isDuplicate = (createErr?.message || "").toLowerCase().includes("already registered");
    return json({ error: isDuplicate ? "email_already_registered" : "create_user_failed", detail: createErr?.message }, isDuplicate ? 409 : 500);
  }

  const { error: insertErr } = await admin.from("staff_profiles").insert({
    id: created.user.id,
    vorname, nachname,
    // full_name is a GENERATED ALWAYS column (vorname || ' ' || nachname)
    // -- inserting it explicitly fails outright, it's never a value to set.
    role, fach,
    is_admin: false,
    email: finalEmail,
    practice_id: caller.practice_id,
    username: kuerzel,
    must_change_password: true,
  });
  if (insertErr) {
    console.error("create-staff-directly: staff_profiles insert failed", insertErr);
    // Best-effort cleanup so a failed second half doesn't leave a
    // dangling Auth user with no profile anyone can ever sign into
    // meaningfully (same situation create-patient-auth-user's own ordering
    // avoids by linking an EXISTING row instead of inserting a new one).
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    return json({ error: "profile_insert_failed", detail: insertErr.message }, 500);
  }

  return json({ ok: true, username: kuerzel, tempPassword, email: finalEmail });
});
