import { sb } from './supabase';

// Mirrors vendor/kartei-anamnese.js's loadAnamneseForPatient() -- the real
// anamnese jsonb column (supabase/phase8_anamnese.sql), fetched on demand
// (not part of the main Praxis roster query) since Kartei's Anamnese tab
// is only ever opened for one patient at a time.
export async function getPatientAnamnese(patientId) {
  const { data, error } = await sb.from('patients').select('anamnese').eq('id', patientId).maybeSingle();
  if (error) { console.error('getPatientAnamnese failed', error); return null; }
  return (data && data.anamnese) || null;
}

// Mirrors vendor/kartei-anamnese.js's saveAnamnese() -- doctor-side editing/
// re-saving of a patient's Anamnese, same jsonb column a patient's own
// submission (patient-app's AnamneseScreen.jsx/patientSetAnamnese()) writes
// to, so either side can fill in or correct it from any device.
export async function savePatientAnamnese(patientId, data) {
  const { error } = await sb.from('patients').update({ anamnese: data }).eq('id', patientId);
  if (error) { console.error('savePatientAnamnese failed', error); throw error; }
}
