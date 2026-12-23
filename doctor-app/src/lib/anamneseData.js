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
