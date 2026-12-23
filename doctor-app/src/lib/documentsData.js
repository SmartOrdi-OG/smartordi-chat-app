import { sb } from './supabase';

// Mirrors doctor.html's Kartei "Dokumente" tab (vendor/kartei-documents.js)
// -- renderKarteiDocuments()/downloadKarteiDocument()/deleteKarteiDocument().
// uploadPatientDocument() itself already lives in lib/rezeptData.js (the
// Rezept tab needed it first); reused here rather than duplicated again.
export const DOCUMENT_CATEGORIES = [
  { key: 'befund', label: 'Befund' },
  { key: 'ueberweisung', label: 'Überweisung' },
  { key: 'rezept', label: 'Rezept' },
  { key: 'sonstiges', label: 'Sonstiges' },
];
export const DOCUMENT_CATEGORY_LABEL = Object.fromEntries(DOCUMENT_CATEGORIES.map((c) => [c.key, c.label]));

export function formatFileSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

const COLUMNS = 'id,category,title,filename,mime_type,size_bytes,body_text,created_at';

export async function getDocumentsForPatient(patientId) {
  const { data, error } = await sb.from('patient_documents').select(COLUMNS).eq('patient_id', patientId).order('created_at', { ascending: false });
  if (error) { console.error('getDocumentsForPatient failed', error); return []; }
  return data || [];
}

export async function getPatientDocumentFile(docId) {
  const { data, error } = await sb.from('patient_documents').select('filename,mime_type,file_data').eq('id', docId).maybeSingle();
  if (error) { console.error('getPatientDocumentFile failed', error); return null; }
  if (!data) return null;
  return { filename: data.filename, mimeType: data.mime_type, base64: data.file_data };
}

export async function deletePatientDocument(docId) {
  const { error } = await sb.from('patient_documents').delete().eq('id', docId);
  if (error) { console.error('deletePatientDocument failed', error); throw error; }
}

// FileReader wrapped as a Promise -- mirrors doctor.html's fileToBase64().
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Browser download of a base64 file -- mirrors downloadKarteiDocument().
export async function triggerFileDownload(filename, mimeType, base64) {
  const blob = await (await fetch('data:' + mimeType + ';base64,' + base64)).blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Mirrors getPlanUploadMaxBytes()/formatUploadMaxLabel() (vendor/
// staff-accounts.js) -- only the upload-size-limit half of that plan
// lookup, the only part this tab needs.
const PLAN_UPLOAD_MAX_BYTES = { standard: 8 * 1024 * 1024, enterprise: 25 * 1024 * 1024, enterprise_annual: 25 * 1024 * 1024 };
export async function getPlanUploadMaxBytes() {
  const { data } = await sb.from('practices').select('plan').limit(1).maybeSingle();
  const plan = data && data.plan;
  return PLAN_UPLOAD_MAX_BYTES[plan] ?? PLAN_UPLOAD_MAX_BYTES.standard;
}
export function formatUploadMaxLabel(maxBytes) {
  return Math.round(maxBytes / (1024 * 1024)) + ' MB';
}
