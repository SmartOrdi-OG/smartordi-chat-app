import { sb } from './supabase';

// Mirrors secretary-app/src/lib/impfungenData.js (itself mirroring
// secretary.html's VACCINE_SCHEDULE name/key pairs and
// addImpfungEntry()/vendor/patient-data.js, supabase/phase5_impfungen.sql).
export const VACCINE_NAMES = [
  { key: 'sechsfach', name: '6-fach (Diphtherie-Tetanus-Pertussis-Hib-Polio-Hepatitis B)' },
  { key: 'pneumokokken', name: 'Pneumokokken' },
  { key: 'rotavirus', name: 'Rotavirus' },
  { key: 'mmr', name: 'MMR (Masern-Mumps-Röteln)' },
  { key: 'varizellen', name: 'Varizellen (Windpocken)' },
  { key: 'meningokokken_b', name: 'Meningokokken B' },
  { key: 'meningokokken_acwy', name: 'Meningokokken ACWY' },
  { key: 'hpv', name: 'HPV' },
  { key: 'influenza', name: 'Influenza' },
  { key: 'fsme', name: 'FSME (Zecken-Impfung)' },
  { key: 'covid19', name: 'COVID-19' },
];
export const VACCINE_DOSE_LABELS = ['1. Dosis', '2. Dosis', '3. Dosis', 'Auffrischung', 'Einmaldosis'];

export async function getImpfungenForPatient(patientId) {
  const { data, error } = await sb.from('patient_impfungen').select('vaccine_key,vaccine_name,dose_label,datum,next_due,charge').eq('patient_id', patientId).order('datum', { ascending: false });
  if (error) { console.error('getImpfungenForPatient failed', error); return []; }
  return (data || []).map((row) => ({ vaccineKey: row.vaccine_key, vaccineName: row.vaccine_name, doseLabel: row.dose_label, datum: row.datum, nextDue: row.next_due, charge: row.charge }));
}

export async function addImpfungEntry(patientId, entry, uploadedBy) {
  const row = {
    patient_id: patientId,
    vaccine_key: entry.vaccineKey || null,
    vaccine_name: entry.vaccineName,
    dose_label: entry.doseLabel,
    datum: entry.datum,
    next_due: entry.nextDue || null,
    charge: entry.charge || null,
    uploaded_by: uploadedBy || null,
  };
  const { error } = await sb.from('patient_impfungen').insert(row);
  if (error) { console.error('addImpfungEntry failed', error); throw error; }
}
