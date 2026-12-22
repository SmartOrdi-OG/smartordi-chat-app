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
