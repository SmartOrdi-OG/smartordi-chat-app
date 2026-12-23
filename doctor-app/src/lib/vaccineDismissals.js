import { sb } from './supabase';

// Mirrors vendor/patient-data.js's dismissedVaccinesFor()/
// dismissVaccineForPatient() (supabase/phase57_vaccine_dismissals.sql) --
// keyed by (patient_id, vaccine label) rather than a specific due-date, so
// a dismissal survives dueVaccinationsForPatient()'s own "next due" date
// shifting; it only stops applying once a new patient_impfungen entry
// changes which vaccine label is actually being computed as due.
export async function getDismissedVaccines(patientId) {
  const { data, error } = await sb.from('patient_vaccine_dismissals').select('vaccine_label').eq('patient_id', patientId);
  if (error) { console.warn('getDismissedVaccines failed', error); return new Set(); }
  return new Set((data || []).map((r) => r.vaccine_label));
}

// dismissedBy is the doctor's own staff_profiles id -- unlike vendor's
// localStorage-era username string, doctor-app's real Supabase auth makes
// a stable uuid available at dismiss time, same already-established
// substitution as createStaffInvite()'s invitedById.
export async function dismissVaccineForPatient(patientId, vaccineLabel, dismissedBy) {
  const row = { patient_id: patientId, vaccine_label: vaccineLabel, dismissed_by: dismissedBy || null };
  const { error } = await sb.from('patient_vaccine_dismissals').upsert(row, { onConflict: 'patient_id,vaccine_label' });
  if (error) { console.error('dismissVaccineForPatient failed', error); throw error; }
}
