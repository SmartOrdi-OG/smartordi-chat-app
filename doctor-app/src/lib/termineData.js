import { sb } from './supabase';

// Lean port of secretary-app/src/lib/termineData.js's own listTermineForDate()
// -- same table/columns (shared across both staff roles), but scoped to a
// single doctor's own appointments (arzt_id), since a doctor's Dashboard
// only needs their own day, not the whole practice's.
const TERMINE_COLUMNS = 'id,patient_id,patient_name,art,date,time,end_time,status,arzt_id';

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
