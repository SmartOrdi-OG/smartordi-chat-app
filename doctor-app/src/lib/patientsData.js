import { sb } from './supabase';

// Mirrors vendor/patient-data.js's own patient-roster/chat functions used by
// doctor.html's #view-clinic. A doctor never creates patient accounts (that
// stays a secretary job), so this only covers reading the roster and the
// chat thread, not patient-account creation/QR provisioning -- see
// secretary-app/src/lib/patientsData.js for that side.
const PATIENTS_COLUMNS = 'id,username,name,full_name,fach,dob,adresse,tel,email,versicherung,svnr,is_child,geschlecht,blutgruppe,legacy_history';

function patientRowToJs(row) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    fullName: row.full_name,
    fach: row.fach,
    dob: row.dob,
    adresse: row.adresse,
    tel: row.tel,
    email: row.email,
    versicherung: row.versicherung,
    svnr: row.svnr,
    isChild: !!row.is_child,
    geschlecht: row.geschlecht || null,
    blutgruppe: row.blutgruppe || null,
    legacyHistory: row.legacy_history || null,
  };
}

// Live substring search against the server (name OR SV-Nummer), same as
// secretary-app's own searchPatients().
export async function searchPatients(query, limit) {
  const q = (query || '').trim();
  if (!q) return [];
  const escaped = q.replace(/[%_]/g, '\\$&');
  const { data, error } = await sb.from('patients').select(PATIENTS_COLUMNS)
    .eq('join_status', 'approved')
    .or('full_name.ilike.%' + escaped + '%,svnr.ilike.%' + escaped + '%')
    .order('full_name')
    .limit(limit || 20);
  if (error) {
    console.error('searchPatients failed', error);
    return [];
  }
  return (data || []).map(patientRowToJs);
}

// The unfiltered patient list shown with an empty search box.
export async function listPatients(limit) {
  const { data, error } = await sb.from('patients').select(PATIENTS_COLUMNS)
    .eq('join_status', 'approved')
    .order('full_name')
    .limit(limit || 300);
  if (error) {
    console.error('listPatients failed', error);
    return [];
  }
  return (data || []).map(patientRowToJs);
}

// ── CHAT (patient_messages) -- same table/shape secretary-app's own chat
// uses (both staff roles message the same patient thread). dir:'in' = from
// the patient, dir:'out' = from staff. ──
const MESSAGE_COLUMNS = 'id,patient_id,dir,type,text,created_at';

function messageRowToJs(row) {
  return {
    id: row.id,
    out: row.dir === 'out',
    text: row.text,
    time: row.created_at
      ? new Date(row.created_at).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
      : '',
    createdAt: row.created_at,
  };
}

export async function getMessagesForPatient(patientId) {
  const { data, error } = await sb.from('patient_messages').select(MESSAGE_COLUMNS).eq('patient_id', patientId).order('created_at');
  if (error) {
    console.error('getMessagesForPatient failed', error);
    return [];
  }
  return (data || []).map(messageRowToJs);
}

export async function sendMessageToPatient(patientId, text) {
  const row = { patient_id: patientId, dir: 'out', type: 'text', text };
  const { data, error } = await sb.from('patient_messages').insert(row).select(MESSAGE_COLUMNS).single();
  if (error) {
    console.error('sendMessageToPatient failed', error);
    throw error;
  }
  return messageRowToJs(data);
}
