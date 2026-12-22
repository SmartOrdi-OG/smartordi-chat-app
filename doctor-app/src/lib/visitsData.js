import { sb } from './supabase';

// Mirrors vendor/patient-data.js's createPatientVisit()/getVisitsForPatient()
// (supabase/phase27_patient_visits.sql) -- Kartei's "Verlauf" tab real data,
// scoped by patient_id directly since this app's Kartei already has the
// patient's real id on hand (no name-lookup indirection needed here, unlike
// doctor.html's own findPatientIdByFullName() call site).
const VISIT_COLUMNS = 'id,visit_date,visit_type,beschwerde,temperature,blutdruck,schmerz,diagnose,notes,therapy,created_at';

export async function getVisitsForPatient(patientId) {
  const { data, error } = await sb.from('patient_visits').select(VISIT_COLUMNS).eq('patient_id', patientId).order('visit_date', { ascending: false });
  if (error) { console.error('getVisitsForPatient failed', error); return []; }
  return data || [];
}

export async function createPatientVisit(patientId, visit, createdBy) {
  const row = {
    patient_id: patientId,
    visit_date: visit.date,
    visit_type: visit.type,
    beschwerde: visit.beschwerde || null,
    temperature: visit.temp || null,
    blutdruck: visit.bd || null,
    schmerz: visit.schmerz || null,
    diagnose: visit.diag || '',
    notes: visit.notes || null,
    therapy: visit.therapy || null,
    created_by: createdBy || null,
  };
  const { data, error } = await sb.from('patient_visits').insert(row).select(VISIT_COLUMNS).single();
  if (error) { console.error('createPatientVisit failed', error); throw error; }
  return data;
}
