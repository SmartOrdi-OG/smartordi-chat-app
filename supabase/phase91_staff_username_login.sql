-- ══════════════════════════════════════════════════════════════
-- Phase 91: staff login by Kürzel (username) instead of e-mail
--
-- Real request from the practice owner (2026-12-23): daily staff login
-- should use a short Kürzel (first letter of Vorname + first two letters
-- of Nachname, e.g. "Alina Saadat" -> "ASA"), the way IT departments set
-- up login at his own medical-lab job -- not the full e-mail address every
-- time. The real e-mail still exists underneath (Supabase Auth requires
-- one, and it's still used for password-reset), it's just no longer what
-- staff type daily.
--
-- staff_profiles already has vorname/nachname (see phase15's
-- consume_staff_invite and vendor/staff-accounts.js's
-- completePendingPracticeRegistration) for both paths that create a row:
-- 1. register.html: a brand-new practice's first admin (client-side insert)
-- 2. login.html's invite-accept form -> consume_staff_invite() (this file
--    updates that function to also generate+store the username)
--
-- The username has to be unique ACROSS every practice, not just within
-- one -- the login page resolves it to an e-mail before the user has any
-- session/practice context at all, so the lookup can't be RLS-scoped.
-- Run this in the Supabase SQL editor, then run schema_health_check.sql
-- and confirm every row says OK.
-- ══════════════════════════════════════════════════════════════

alter table public.staff_profiles add column if not exists username text;

create unique index if not exists staff_profiles_username_lower_idx
  on public.staff_profiles (lower(username))
  where username is not null;

-- ── Generates a free Kürzel for (vorname, nachname): first letter of
-- vorname + first two letters of nachname, uppercased, with a numeric
-- suffix (2, 3, ...) appended if that base is already taken by someone at
-- ANY practice. security definer so it can check uniqueness across every
-- practice, not just the caller's own (RLS on staff_profiles would
-- otherwise hide every other practice's rows from this check). ──
create or replace function public.suggest_staff_username(p_vorname text, p_nachname text)
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_base text;
  v_candidate text;
  v_suffix int := 0;
begin
  v_base := upper(left(trim(coalesce(p_vorname, '')), 1) || left(trim(coalesce(p_nachname, '')), 2));
  if v_base = '' then
    v_base := 'USR';
  end if;
  v_candidate := v_base;
  loop
    exit when not exists (select 1 from public.staff_profiles where lower(username) = lower(v_candidate));
    v_suffix := v_suffix + 1;
    v_candidate := v_base || v_suffix::text;
  end loop;
  return v_candidate;
end;
$function$;
grant execute on function public.suggest_staff_username(text, text) to authenticated;

-- ── Pre-auth lookup: login.html calls this with whatever the staff member
-- typed, gets back the real e-mail, then signs in with that e-mail +
-- the password as usual. Returns null for an unknown Kürzel -- the login
-- page shows the same generic "Falsches Kürzel oder Passwort" either way,
-- so this can't be used to enumerate which Kürzel exist from the UI; it's
-- still callable directly, so avoid granting it anything beyond the email
-- string itself. ──
create or replace function public.resolve_staff_login_email(p_username text)
returns text
language sql
security definer
set search_path to 'public'
stable
as $function$
  select email from public.staff_profiles where lower(username) = lower(p_username) limit 1;
$function$;
grant execute on function public.resolve_staff_login_email(text) to anon, authenticated;

-- ── consume_staff_invite (phase15): now also generates+stores the new
-- colleague's username at the same moment it creates their staff_profiles
-- row, from the same p_vorname/p_nachname it already receives, and returns
-- it (instead of a plain boolean) so login.html can show it once right
-- after signup -- a changed return type needs a drop, not just `create or
-- replace`. ──
drop function if exists public.consume_staff_invite(text, uuid, text, text);
create function public.consume_staff_invite(p_token text, p_user_id uuid, p_vorname text, p_nachname text)
returns text
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_role text;
  v_fach text;
  v_email text;
  v_practice_id uuid;
  v_username text;
begin
  select role, fach, practice_id into v_role, v_fach, v_practice_id
  from public.staff_invites
  where token = p_token and used = false
  for update;

  if not found then
    return null;
  end if;

  update public.staff_invites
    set used = true, used_by = p_user_id
    where token = p_token;

  select email into v_email from auth.users where id = p_user_id;
  v_username := public.suggest_staff_username(p_vorname, p_nachname);

  insert into public.staff_profiles (id, vorname, nachname, role, fach, is_admin, email, practice_id, username)
  values (p_user_id, p_vorname, p_nachname, v_role, v_fach, false, v_email, v_practice_id, v_username)
  on conflict (id) do nothing;

  return v_username;
end;
$function$;
grant execute on function public.consume_staff_invite(text, uuid, text, text) to authenticated;

-- ── Backfill: every staff_profiles row that predates this migration
-- (including register.html's own direct-insert signups) gets a Kürzel too,
-- so nobody is stuck typing their e-mail forever just because their
-- account is older than this feature. ──
do $$
declare r record;
begin
  for r in select id, vorname, nachname from public.staff_profiles where username is null loop
    update public.staff_profiles
      set username = public.suggest_staff_username(coalesce(r.vorname, 'X'), coalesce(r.nachname, 'XX'))
      where id = r.id;
  end loop;
end $$;
