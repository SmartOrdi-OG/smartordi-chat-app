import { sb } from './supabase';

// Structured lab VALUES (patient_lab_results, supabase/phase70_patient_
// lab_results.sql) -- distinct from the uploaded-PDF rows in
// lib/documentsData.js. First (and so far only) writer is the
// Normdatensatz (ENDS 1) import's #L block; read-only here on purpose,
// same as doctor.html's own Kartei Labor tab.
const LAB_RESULT_COLUMNS = 'id,datum,bezeichnung,wert,ergebnis_text,gruppe,quelle,created_at';

export async function getLabResultsForPatient(patientId) {
  const { data, error } = await sb.from('patient_lab_results').select(LAB_RESULT_COLUMNS).eq('patient_id', patientId).order('datum', { ascending: false });
  if (error) { console.error('getLabResultsForPatient failed', error); return []; }
  return data || [];
}
