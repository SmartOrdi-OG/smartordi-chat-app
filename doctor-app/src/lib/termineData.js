import { sb } from './supabase';
import { sendSystemMessageToPatient } from './patientsData';

// Lean port of secretary-app/src/lib/termineData.js's own listTermineForDate()
// -- same table/columns (shared across both staff roles), but scoped to a
// single doctor's own appointments (arzt_id), since a doctor's Dashboard
// only needs their own day, not the whole practice's. started_at/
// completed_at/next_notified_at (supabase/phase7_termin_visit_state.sql,
// phase81_termin_next_notified.sql) back the Kalender's Start/Fertig visit
// tracking and its "your turn is approaching" patient notification -- both
// added in Phase 19 of the doctor.html -> React port.
const TERMINE_COLUMNS = 'id,patient_id,patient_name,art,date,time,end_time,status,arzt_id,started_at,completed_at,next_notified_at';

function terminRowToJs(row) {
  return {
    id: row.id,
    patientId: row.patient_id,
    patient: row.patient_name,
    art: row.art,
    date: row.date,
    time: row.time,
    endTime: row.end_time,
    status: row.status,
    arztId: row.arzt_id,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    nextNotifiedAt: row.next_notified_at,
  };
}

export async function listTermineForDoctorOnDate(arztId, date) {
  const { data, error } = await sb.from('termine').select(TERMINE_COLUMNS)
    .eq('arzt_id', arztId).eq('date', date).order('time');
  if (error) {
    console.error('listTermineForDoctorOnDate failed', error);
    return [];
  }
  return (data || []).map(terminRowToJs);
}

// Kalender's Woche/Monat views need a whole date range at once rather than
// one day at a time.
export async function listTermineForDoctorInRange(arztId, startDate, endDate) {
  const { data, error } = await sb.from('termine').select(TERMINE_COLUMNS)
    .eq('arzt_id', arztId).gte('date', startDate).lte('date', endDate).order('date').order('time');
  if (error) {
    console.error('listTermineForDoctorInRange failed', error);
    return [];
  }
  return (data || []).map(terminRowToJs);
}

// Explicit, doctor-driven visit progress (supabase/phase7_termin_visit_state.sql)
// -- ported from vendor/patient-data.js's own startTerminVisit()/
// completeTerminVisit(). Deliberately not inferred from the clock (the
// doctor's day can run behind schedule or patients can be seen out of
// order) -- 'now' only means the doctor explicitly clicked Start, 'done'
// only means they explicitly clicked Fertig. Returns the new timestamp (or
// null on failure) so the caller can update its own local state instead of
// refetching.
export async function startTerminVisit(id) {
  const now = new Date().toISOString();
  const { error } = await sb.from('termine').update({ started_at: now }).eq('id', id);
  if (error) {
    console.error('startTerminVisit failed', error);
    return null;
  }
  return now;
}

export async function completeTerminVisit(id) {
  const now = new Date().toISOString();
  const { error } = await sb.from('termine').update({ completed_at: now }).eq('id', id);
  if (error) {
    console.error('completeTerminVisit failed', error);
    return null;
  }
  return now;
}

// Real gap found via competitor research (several standalone "digital
// waiting room" apps exist specifically for this): the moment a visit
// STARTS (not when it finishes), tell whichever of this doctor's other
// appointments today is still fully untouched (not started/completed/
// cancelled/already-notified) and earliest by time that "the appointment
// before yours just began" -- gives that patient real travel time instead
// of only pinging them once the room is already free. dayTermine is the
// caller's already-loaded list for startedTermin's own date (ported from
// vendor's own in-memory _termine cache, which this port doesn't keep) --
// passing it in avoids a second fetch for data the caller already has.
// next_notified_at guards against double-notifying the same patient if a
// doctor re-renders/clicks Start again. chatEnabled lets the caller gate
// this on the practice's own Praxis-Chat toggle (Einstellungen) without
// this function needing to know how that setting is stored.
export async function notifyNextWaitingPatient(startedTermin, dayTermine, chatEnabled) {
  if (!startedTermin || chatEnabled === false) return;
  const next = (dayTermine || [])
    .filter((t) => t.id !== startedTermin.id && t.status !== 'abgesagt' && !t.startedAt && !t.completedAt && !t.nextNotifiedAt)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''))[0];
  if (!next || !next.patientId) return;
  try {
    await sendSystemMessageToPatient(
      next.patientId,
      '🕒 Der Termin vor dir hat gerade begonnen — du kannst jetzt langsam in die Praxis kommen.',
      'chat.system.turnApproaching', {},
    );
    const now = new Date().toISOString();
    const { error } = await sb.from('termine').update({ next_notified_at: now }).eq('id', next.id);
    if (error) {
      console.error('notifyNextWaitingPatient: marking next_notified_at failed', error);
      return;
    }
    next.nextNotifiedAt = now;
  } catch (e) {
    console.error('notifyNextWaitingPatient failed', e);
  }
}

// "Patient weiterleiten" (internal transfer to a colleague doctor at this
// practice) -- ported from vendor/patient-data.js's own bulkReassignTermine().
// Reassigns this patient's own upcoming, non-cancelled appointments with the
// current doctor to a colleague; past/cancelled ones stay as history.
// Returns {count,error} rather than a bare number -- the caller needs to
// tell "a real DB error happened" apart from "the update legitimately
// matched zero rows" (the patient simply had no upcoming appointment with
// this doctor), which a plain 0 can't distinguish.
export async function bulkReassignTermine(patientName, fromArztId, toArztId, fromDate) {
  const { data, error } = await sb.from('termine').update({ arzt_id: toArztId })
    .eq('patient_name', patientName).eq('arzt_id', fromArztId).neq('status', 'abgesagt').gte('date', fromDate)
    .select();
  if (error) {
    console.error('bulkReassignTermine failed', error);
    return { count: 0, error };
  }
  return { count: data ? data.length : 0, error: null };
}

// Einstellungen's e-card/ELGA info card -- a rough, non-authoritative
// indicator for the ~300-patients/year proportionality exemption (not a
// Smartordi feature; just a pointer for the doctor's own legal check).
// Mirrors updateElgaPatientCount(): distinct patients with at least one
// COMPLETED (not just booked) Termin in the last 365 days, practice-wide
// (not just this doctor's own) -- same scope as the vendor source, which
// reads the whole practice's shared termine cache here, not a per-arzt one.
export async function countDistinctPatientsWithCompletedVisitSince(days) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { data, error } = await sb.from('termine').select('patient_id')
    .not('completed_at', 'is', null).gte('date', cutoff);
  if (error) {
    console.error('countDistinctPatientsWithCompletedVisitSince failed', error);
    return 0;
  }
  return new Set((data || []).map((r) => r.patient_id)).size;
}
