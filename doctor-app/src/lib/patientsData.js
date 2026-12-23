import { sb } from './supabase';

// Mirrors vendor/patient-data.js's own patient-roster/chat functions used by
// doctor.html's #view-clinic. A doctor never creates patient accounts (that
// stays a secretary job), so this only covers reading the roster and the
// chat thread, not patient-account creation/QR provisioning -- see
// secretary-app/src/lib/patientsData.js for that side.
const PATIENTS_COLUMNS = 'id,username,name,full_name,fach,dob,adresse,tel,email,versicherung,svnr,is_child,geschlecht,blutgruppe,legacy_history,diagnosen,allergie,cave';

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
    diagnosen: row.diagnosen || null,
    allergie: row.allergie || null,
    cave: row.cave || null,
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

// The Kartei-internal "Suche" tab's own search (vendor's own
// searchPatientsByCriteria()/searchPatient()) -- unlike searchPatients()
// above (one text box, name OR svnr), this is three separate criteria
// (name/svnr/dob) each independently optional, matched with AND, into its
// own results panel rather than filtering the sidebar list.
export async function searchPatientsByCriteria({ name, svnr, dob } = {}) {
  const n = (name || '').trim();
  const s = (svnr || '').trim();
  if (!n && !s && !dob) return [];
  let q = sb.from('patients').select(PATIENTS_COLUMNS).eq('join_status', 'approved');
  if (n) q = q.ilike('full_name', '%' + n.replace(/[%_]/g, '\\$&') + '%');
  if (s) q = q.ilike('svnr', '%' + s.replace(/[%_]/g, '\\$&') + '%');
  if (dob) q = q.eq('dob', dob);
  const { data, error } = await q.order('full_name').limit(50);
  if (error) {
    console.error('searchPatientsByCriteria failed', error);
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

// Single-patient fetch by id -- used by KalenderView.jsx to open a Kartei
// straight from a Termin card (which only carries patientId/patient name,
// not the full row KarteiPanel needs).
export async function getPatientById(id) {
  const { data, error } = await sb.from('patients').select(PATIENTS_COLUMNS).eq('id', id).maybeSingle();
  if (error || !data) return null;
  return patientRowToJs(data);
}

// Dashboard stat-card counts -- count-only queries (same { count: 'exact',
// head: true } pattern as getNoShowCount() below), not the full rows.
export async function getActivePatientCount() {
  const { count, error } = await sb.from('patients').select('id', { count: 'exact', head: true }).eq('join_status', 'approved');
  if (error) {
    console.error('getActivePatientCount failed', error);
    return 0;
  }
  return count || 0;
}

export async function getTotalMessageCount() {
  const { count, error } = await sb.from('patient_messages').select('id', { count: 'exact', head: true });
  if (error) {
    console.error('getTotalMessageCount failed', error);
    return 0;
  }
  return count || 0;
}

// ── CHAT (patient_messages) -- same table/shape secretary-app's own chat
// uses (both staff roles message the same patient thread). dir:'in' = from
// the patient, dir:'out' = from staff. ──
const MESSAGE_COLUMNS = 'id,patient_id,dir,type,text,filename,doc_id,created_at';

function messageRowToJs(row) {
  return {
    id: row.id,
    out: row.dir === 'out',
    text: row.text,
    filename: row.filename || null,
    docId: row.doc_id || null,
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

// Same shape doctor.html's own appendRealMessage() writes for a generated
// document (Rezept/Überweisung/Attest) sent via chat instead of printed --
// kept separate from the plain-text sendMessageToPatient() above since the
// chat thread doesn't render these as document cards yet (that's deferred
// along with the rest of the Dokumente tab); the text itself already reads
// fine as a normal message in the meantime.
export async function sendDocumentMessageToPatient(patientId, { text, filename, docId, docSub, msgKey, msgParams }) {
  const row = {
    patient_id: patientId, dir: 'out', type: 'uw', text,
    filename: filename || null, doc_id: docId || null, doc_sub: docSub || null,
    msg_key: msgKey || null, msg_params: msgParams || null,
  };
  const { data, error } = await sb.from('patient_messages').insert(row).select(MESSAGE_COLUMNS).single();
  if (error) {
    console.error('sendDocumentMessageToPatient failed', error);
    throw error;
  }
  return messageRowToJs(data);
}

// Plain system-notice chat message (e.g. "Sie wurden an Dr. X
// weitergeleitet.") -- same msg_key/msg_params translation hook as
// sendDocumentMessageToPatient() above, but with no attached document.
export async function sendSystemMessageToPatient(patientId, text, msgKey, msgParams) {
  const row = { patient_id: patientId, dir: 'out', type: 'text', text, msg_key: msgKey || null, msg_params: msgParams || null };
  const { data, error } = await sb.from('patient_messages').insert(row).select(MESSAGE_COLUMNS).single();
  if (error) {
    console.error('sendSystemMessageToPatient failed', error);
    throw error;
  }
  return messageRowToJs(data);
}

// ── KARTEI (Stammdaten) -- mirrors populateKarteiStamm()'s own data, but
// only the fields that actually have a real column behind them (Sprache/
// DSGVO-Einwilligung are still mock-only in doctor.html itself -- no
// migration ever added those two, so they're left out here rather than
// invented). Diagnosen/Allergie/Blutgruppe/Cave all exist for real
// (supabase/phase10_clinical_fields.sql, phase80_patient_cave.sql). ──
export async function getNoShowCount(patientId) {
  const { count, error } = await sb.from('termine').select('id', { count: 'exact', head: true })
    .eq('patient_id', patientId).eq('status', 'nicht_erschienen');
  if (error) {
    console.error('getNoShowCount failed', error);
    return 0;
  }
  return count || 0;
}

export async function updatePatientCave(patientId, cave) {
  const { error } = await sb.from('patients').update({ cave: cave || null }).eq('id', patientId);
  if (error) {
    console.error('updatePatientCave failed', error);
    throw error;
  }
}
