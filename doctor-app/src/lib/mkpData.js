import { sb } from './supabase';

// MKP (Mutter-Kind-Pass) exam records, supabase/phase4_mkp_untersuchungen.sql
// -- staff-only, never shown to the patient (the parents already carry the
// official physical booklet). One row per (patient, exam_key); `data` is a
// jsonb blob whose shape is defined per-exam in lib/mkpExams.js.
export async function getMkpExamsForPatient(patientId) {
  const { data, error } = await sb.from('mkp_untersuchungen').select('exam_key,data,completed_at').eq('patient_id', patientId);
  if (error) { console.error('getMkpExamsForPatient failed', error); return []; }
  return (data || []).map((row) => ({ examKey: row.exam_key, data: row.data || {}, completedAt: row.completed_at }));
}

export async function saveMkpExam(patientId, examKey, fieldData, uploadedBy) {
  const row = {
    patient_id: patientId,
    exam_key: examKey,
    data: fieldData,
    completed_at: new Date().toISOString(),
    uploaded_by: uploadedBy || null,
  };
  const { data, error } = await sb.from('mkp_untersuchungen').upsert(row, { onConflict: 'patient_id,exam_key' }).select('exam_key,data,completed_at').single();
  if (error) { console.error('saveMkpExam failed', error); throw error; }
  return { examKey: data.exam_key, data: data.data || {}, completedAt: data.completed_at };
}
