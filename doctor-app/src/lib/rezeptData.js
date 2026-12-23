import { jsPDF } from 'jspdf';
import { sb } from './supabase';

// Issuing doctor's own name/Fachrichtung/stamp/signature (staff_profiles),
// plus the practice's Adresse (practices) -- same two lookups secretary-
// app's attesteData.js does for Atteste, reused here for the Rezept's own
// "Ausstellende Ärztin" box. stempel_data_url/sig_data_url stay empty until
// a later phase actually builds the upload UI for them; buildRezeptPdf()
// below tolerates either being blank, same as doctor.html's own print path.
export async function getRezeptDoctorInfo(doctorId) {
  const [{ data: staff }, { data: practice }] = await Promise.all([
    sb.from('staff_profiles').select('full_name,fach,stempel_data_url,sig_data_url').eq('id', doctorId).maybeSingle(),
    sb.from('practices').select('adresse').limit(1).maybeSingle(),
  ]);
  return {
    fullName: (staff && staff.full_name) || '—',
    fach: (staff && staff.fach) || '—',
    stempelDataUrl: (staff && staff.stempel_data_url) || '',
    sigDataUrl: (staff && staff.sig_data_url) || '',
    adresse: (practice && practice.adresse) || '',
  };
}

// Structured storage (supabase/phase38_rezepte_ueberweisungen.sql +
// phase39_rezept_med3_med4.sql) -- alongside the PDF upload, not instead
// of it, so the medication data stays queryable even without opening the
// PDF itself.
const REZEPT_COLUMNS = 'id,datum,med1,packungen1,dosierung1,med2,packungen2,dosierung2,med3,packungen3,dosierung3,med4,packungen4,dosierung4,notizen,rezeptgebuehrenbefreit,document_id,created_at';
export async function createPatientRezept(patientId, fields, createdBy, documentId) {
  const row = {
    patient_id: patientId,
    datum: fields.datum || new Date().toISOString().slice(0, 10),
    med1: fields.med1 || null, packungen1: fields.pack1 || null, dosierung1: fields.dose1 || null,
    med2: fields.med2 || null, packungen2: fields.pack2 || null, dosierung2: fields.dose2 || null,
    med3: fields.med3 || null, packungen3: fields.pack3 || null, dosierung3: fields.dose3 || null,
    med4: fields.med4 || null, packungen4: fields.pack4 || null, dosierung4: fields.dose4 || null,
    notizen: fields.notes || null,
    rezeptgebuehrenbefreit: !!fields.befreit,
    document_id: documentId || null,
    created_by: createdBy || null,
  };
  const { data, error } = await sb.from('patient_rezepte').insert(row).select(REZEPT_COLUMNS).single();
  if (error) {
    console.error('createPatientRezept failed', error);
    throw error;
  }
  return data;
}

export async function uploadPatientDocument(patientId, doc, uploadedBy) {
  const row = {
    patient_id: patientId,
    category: doc.category || 'sonstiges',
    title: doc.title,
    filename: doc.filename || null,
    mime_type: doc.base64Data ? (doc.mimeType || 'application/pdf') : null,
    size_bytes: doc.sizeBytes || null,
    file_data: doc.base64Data || null,
    body_text: doc.bodyText || null,
    uploaded_by: uploadedBy || null,
  };
  const { data, error } = await sb.from('patient_documents').insert(row).select('id,category,title,filename,mime_type,size_bytes,body_text,created_at').single();
  if (error) {
    console.error('uploadPatientDocument failed', error);
    throw error;
  }
  return data;
}

// Same iframe-print-then-cleanup approach secretary-app's attesteData.js
// already uses for Atteste (ported from doctor.html's own
// openPdfAndPrint()).
export function openPdfAndPrint(blobUrl) {
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;top:-10000px;left:-10000px;width:1px;height:1px;border:0;';
  iframe.src = blobUrl;
  document.body.appendChild(iframe);
  const cleanup = () => iframe.remove();
  iframe.onload = () => {
    try { iframe.contentWindow.focus(); iframe.contentWindow.print(); }
    catch { cleanup(); window.open(blobUrl); }
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(cleanup, 120000);
}

// Builds the actual Rezept PDF -- shared by the Drucken (physical print)
// and Per Chat senden actions, ported from vendor/kartei-rezept-
// ueberweisung.js's buildRezeptPdf(), adapted to take explicit arguments
// instead of reading the DOM directly (that DOM-reading approach is how
// the original stayed broken for a while: it referenced a `currentPatient`
// variable that was never defined anywhere, so its only action silently
// threw on every call).
export function buildRezeptPdf({ patient, arzt, medikamente, notes, befreit }) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const T = (text, x, y, size = 10, style = 'normal', color = [0, 0, 0]) => {
    doc.setFontSize(size); doc.setFont('helvetica', style); doc.setTextColor(...color);
    doc.text(String(text || ''), x, y);
  };
  const L = (x1, y1, x2, y2, w = 0.3) => { doc.setLineWidth(w); doc.line(x1, y1, x2, y2); };
  const R = (x, y, w, h, lw = 0.3) => { doc.setLineWidth(lw); doc.rect(x, y, w, h); };

  let y = 15;

  T('KASSENREZEPT', 15, 14, 18, 'bold', [30, 64, 175]);
  T('Österreich · DSGVO-konform', 140, 10, 8, 'normal', [120, 120, 120]);
  T(new Date().toLocaleDateString('de-AT'), 140, 16, 9, 'normal', [120, 120, 120]);
  doc.setDrawColor(30, 64, 175); L(10, 20, 200, 20, 0.6);
  y = 28;

  R(10, y, 90, 22);
  T('Ausstellende Ärztin/Arzt:', 13, y + 6, 8, 'normal', [120, 120, 120]);
  T(arzt.fullName, 13, y + 12, 11, 'bold');
  T(arzt.fach + ' · ' + (arzt.adresse || '—'), 13, y + 18, 8);

  R(105, y, 95, 22);
  T('Patient/in:', 108, y + 6, 8, 'normal', [120, 120, 120]);
  T(patient.name || '—', 108, y + 12, 11, 'bold');
  T('SV-Nr: ' + (patient.svnr || '—') + '  Geb: ' + (patient.dob || '—'), 108, y + 18, 8);
  y += 30;

  if (befreit) {
    doc.setFillColor(240, 253, 244); doc.rect(10, y, 190, 9, 'F');
    doc.setLineWidth(0.5); doc.setDrawColor(34, 197, 94); doc.rect(10, y, 190, 9);
    T('✓  REZEPTGEBÜHRENBEFREIT', 15, y + 6, 10, 'bold', [22, 163, 74]);
    y += 14;
  }

  T('Verordnungen:', 10, y + 6, 11, 'bold');
  y += 10;
  L(10, y, 200, y);
  y += 4;

  let medNum = 0;
  for (const m of medikamente) {
    if (!m.med) continue;
    medNum++;
    doc.setFillColor(248, 250, 252); doc.rect(10, y, 190, 18, 'F');
    R(10, y, 190, 18);
    T(medNum + '.', 13, y + 7, 10, 'bold');
    T(m.med, 20, y + 7, 12, 'bold');
    T('Packungen: ' + m.pack, 20, y + 14, 9, 'normal', [80, 80, 80]);
    T('Dosierung: ' + m.dose, 80, y + 14, 9, 'normal', [80, 80, 80]);
    y += 24;
  }

  if (notes) {
    y += 4;
    T('Hinweise:', 10, y, 9, 'bold', [100, 100, 100]);
    y += 5;
    const lines = doc.splitTextToSize(notes, 180);
    doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(60, 60, 60);
    doc.text(lines, 10, y);
    y += lines.length * 5 + 6;
  }

  y = Math.max(y, 220);
  L(10, y, 200, y);
  y += 8;

  if (arzt.stempelDataUrl) { try { doc.addImage(arzt.stempelDataUrl, 'PNG', 10, y, 42, 28); } catch { /* ignore */ } }
  if (arzt.sigDataUrl) { try { doc.addImage(arzt.sigDataUrl, 'PNG', 16, y + 5, 34, 18); } catch { /* ignore */ } }
  T('Stempel & Unterschrift', 10, y + 32, 8, 'normal', [150, 150, 150]);
  T(arzt.fullName, 60, y + 14, 9, 'bold');
  T(arzt.fach + (arzt.adresse ? ' · ' + arzt.adresse.split(',').pop().trim() : ''), 60, y + 19, 7, 'normal', [120, 120, 120]);

  doc.setFillColor(248, 250, 252); doc.rect(0, 282, 210, 15, 'F');
  T('DSGVO-konform', 10, 290, 7, 'normal', [150, 150, 150]);
  T('Datum: ' + new Date().toLocaleDateString('de-AT'), 170, 290, 7, 'normal', [150, 150, 150]);

  return doc;
}
