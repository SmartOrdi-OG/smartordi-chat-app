-- ══════════════════════════════════════════════════════════════
-- Phase 92: direct staff account creation (admin-assigned temp password)
--
-- Real request from the practice owner (2026-12-23): the existing
-- invite-link flow (phase91's StaffInviteModal, QR code + self-chosen
-- password) assumes the admin and the new colleague are on separate
-- devices and the new colleague picks their own e-mail/password. His own
-- medical-lab job does it the other way round -- IT tells you your Kürzel
-- and hands you a ready-made temporary password, you log in, and the
-- system then forces you to pick your own permanent password on that
-- first login. Both account-creation paths now coexist: the invite link
-- stays for when self-service makes sense, this adds the admin-assigned
-- path for when it doesn't (no QR scanner needed, no second device).
--
-- Run this, then run schema_health_check.sql and confirm every row says OK.
-- ══════════════════════════════════════════════════════════════

-- ── Set on a staff_profiles row created via the new
-- create-staff-directly Edge Function (never by the invite-link path,
-- which already lets the new colleague pick their own password up
-- front) -- login.html's doLogin() checks this right after a successful
-- sign-in and, if true, shows the same "choose a new password" screen it
-- already uses for e-mail-based password recovery instead of continuing
-- straight to /doctor or /secretary; submitRecoveryPassword() clears it
-- back to false once a real password has been saved. ──
alter table public.staff_profiles add column if not exists must_change_password boolean not null default false;

-- ── create-staff-directly (the new Edge Function) authenticates as the
-- inviting admin's own JWT for its authorization check, but needs the
-- Kürzel generator under the SERVICE-ROLE client for the actual account
-- creation (same client that calls auth.admin.createUser(), since the new
-- colleague has no session of their own yet to call this as). ──
grant execute on function public.suggest_staff_username(text, text) to service_role;
