import { jsPDF } from 'jspdf';
import { sb } from './supabase';

// Mirrors vendor/kartei-rezept-ueberweisung.js's own buildUeberweisungPdf()
// (the jsPDF direct-drawing version, shared by its downloadUwPDF() and
// handleUwSend() -- not the separate buildUwA4() live HTML preview, which
// doctor-app skips same as Rezept/Atteste skipped their own modal/preview
// steps) and createPatientUeberweisung() (vendor/patient-data.js,
// supabase/phase38_rezepte_ueberweisungen.sql). The original's "E-Mail
// senden" checkbox never actually sent an email (just showed a fake
// success message) -- left out here as purely cosmetic, same reasoning as
// MKP's per-field icons.
export const UEBERWEISUNG_KOSTENTRAEGER = ['ÖGK', 'BVAEB', 'SVS', 'KFL', 'Andere'];
export const UEBERWEISUNG_STATUS = [
  { code: '1', label: 'Erwerbstätig' },
  { code: '5', label: 'Pensionist/in' },
  { code: '7', label: 'Arbeitslos' },
  { code: '9', label: 'Kriegshinterbliebene' },
];
export const UEBERWEISUNG_DRINGLICHKEIT = ['Normal', 'Dringend', 'Notfall'];

function fmtDate(iso) {
  if (!iso) return new Date().toLocaleDateString('de-AT');
  const d = new Date(iso);
  if (isNaN(d.getTime())) return new Date().toLocaleDateString('de-AT');
  return d.toLocaleDateString('de-AT');
}

export function buildUeberweisungPdf(patient, fields, arzt) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const L = (x1, y1, x2, y2, w = 0.3) => { doc.setLineWidth(w); doc.line(x1, y1, x2, y2); };
  const R = (x, y, w, h, lw = 0.3) => { doc.setLineWidth(lw); doc.rect(x, y, w, h); };
  const T = (text, x, y, size = 10, style = 'normal', color = [0, 0, 0]) => {
    doc.setFontSize(size); doc.setFont('helvetica', style); doc.setTextColor(...color);
    doc.text(String(text || ''), x, y);
  };

  const d = {
    pName: patient.fullName || patient.name || '?',
    pAdresse: patient.adresse || '',
    pSVNR: patient.svnr || '',
    kt: fields.kt || 'ÖGK',
    status: fields.status || '1',
    von: (arzt && arzt.fullName) || '—',
    an: fields.an || '–',
    anAdresse: fields.anAdresse || '',
    anTel: fields.anTel || '',
    fach: fields.fach || '–',
    dring: fields.dring || 'Normal',
    diag: fields.diag || '–',
    wegen: fields.wegen || '–',
    notes: fields.notes || '–',
    au: fields.au ? 'Ja' : 'Nein',
    rez: fields.rez ? 'Ja' : 'Nein',
    datum: fmtDate(fields.datumIso),
  };

  let y = 15;
  doc.setFontSize(24); doc.setFont('helvetica', 'bolditalic'); doc.setTextColor(0, 0, 0);
  doc.text('Überweisung', 15, y);
  R(160, 8, 35, 12, 0.5); T(d.kt, 177, 16, 11, 'bold'); T('Kostenträger', 161, 22, 7, 'normal', [120, 120, 120]);
  y += 6; T('Gilt nicht als Vorbewilligung für eine spätere stationäre Krankenhausaufnahme.', 15, y, 7, 'normal', [100, 100, 100]);
  y += 4; L(15, y, 195, y, 0.5); y += 5;

  UEBERWEISUNG_KOSTENTRAEGER.forEach((kt, i) => {
    const x = 15 + i * 36;
    if (d.kt === kt) { doc.setFillColor(0, 0, 0); doc.rect(x, y, 36, 7, 'F'); T(kt, x + 18, y + 5, 9, 'bold', [255, 255, 255]); }
    else { R(x, y, 36, 7); T(kt, x + 18, y + 5, 9, 'normal', [0, 0, 0]); }
  }); y += 7;

  const sts = [['1', 'Erwerbstätig', 22], ['5', 'Pensionist', 22], ['7', 'Arbeitslos', 22], ['9', 'Kriegshinterbliebene', 34]];
  let sx = 15;
  sts.forEach(([n, l, w]) => {
    if (d.status === n) { doc.setFillColor(0, 0, 0); doc.rect(sx, y, w, 10, 'F'); T(n, sx + w / 2 - 1, y + 5, 11, 'bold', [255, 255, 255]); T(l.substring(0, 8), sx + 2, y + 9, 6, 'normal', [200, 200, 200]); }
    else { R(sx, y, w, 10); T(n, sx + w / 2 - 1, y + 5, 11, 'bold'); T(l.substring(0, 7), sx + 2, y + 9, 6, 'normal', [120, 120, 120]); }
    sx += w;
  });
  R(sx, y, 195 - sx, 10); T('Bitte zutreffendes Feld bezeichnen!', sx + 2, y + 6, 7, 'normal', [100, 100, 100]); y += 12;

  R(15, y, 180, 10); T('Familienname / Vorname', 17, y + 3, 7, 'normal', [120, 120, 120]); T(d.pName, 17, y + 8, 12, 'bold'); y += 10;
  R(15, y, 90, 9); R(105, y, 90, 9);
  T('Anschrift', 17, y + 3, 7, 'normal', [120, 120, 120]); T(d.pAdresse, 17, y + 7.5, 9);
  T('Versicherungsnummer', 107, y + 3, 7, 'normal', [120, 120, 120]);
  doc.setFont('courier', 'bold'); doc.setFontSize(11); doc.text(d.pSVNR, 107, y + 7.5); doc.setFont('helvetica', 'normal'); y += 9;
  R(15, y, 90, 8); R(105, y, 90, 8);
  T('Beschäftigt bei (Dienstgeber)', 17, y + 3, 7, 'normal', [120, 120, 120]);
  T('Versicherte/r (Angehörige/r)', 107, y + 3, 7, 'normal', [120, 120, 120]); y += 9;

  doc.setFillColor(0, 0, 0); doc.rect(15, y, 180, 5, 'F'); doc.setTextColor(255, 255, 255); doc.setFontSize(8); doc.setFont('helvetica', 'bold');
  doc.text('ÜBERWEISUNG', 17, y + 3.5); doc.setTextColor(0, 0, 0); y += 5;
  R(15, y, 90, 8); R(105, y, 90, 8); T('Von', 17, y + 3, 7, 'normal', [120, 120, 120]); T(d.von, 17, y + 7, 9); T('Überweisung an', 107, y + 3, 7, 'normal', [120, 120, 120]); T(d.an, 107, y + 7, 9); y += 8;
  if (d.anAdresse || d.anTel) {
    R(15, y, 90, 8); R(105, y, 90, 8);
    T('Anschrift (Arzt/Krankenhaus)', 17, y + 3, 7, 'normal', [120, 120, 120]); T(d.anAdresse || '–', 17, y + 7, 9);
    T('Telefon (Arzt/Krankenhaus)', 107, y + 3, 7, 'normal', [120, 120, 120]); T(d.anTel || '–', 107, y + 7, 9);
    y += 8;
  }
  R(15, y, 90, 8); R(105, y, 90, 8); T('Fachrichtung', 17, y + 3, 7, 'normal', [120, 120, 120]); T(d.fach, 17, y + 7, 10, 'bold');
  T('Dringlichkeit', 107, y + 3, 7, 'normal', [120, 120, 120]);
  const dc = d.dring === 'Notfall' ? [220, 38, 38] : d.dring === 'Dringend' ? [217, 119, 6] : [0, 0, 0];
  T(d.dring, 107, y + 7, 10, 'bold', dc); doc.setTextColor(0, 0, 0); y += 9;

  doc.setFillColor(0, 0, 0); doc.rect(15, y, 180, 5, 'F'); doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8);
  doc.text('DIAGNOSE & BEFUND', 17, y + 3.5); doc.setTextColor(0, 0, 0); y += 5;
  R(15, y, 180, 9); T('Diagnose', 17, y + 3, 7, 'normal', [120, 120, 120]); T(d.diag, 17, y + 8, 10, 'bold'); y += 9;
  R(15, y, 180, 9); T('wegen', 17, y + 3, 7, 'normal', [120, 120, 120]); T(d.wegen, 17, y + 8, 9); y += 9;
  const nlines = doc.splitTextToSize(d.notes, 174);
  const nh = Math.max(14, nlines.length * 4 + 8); R(15, y, 180, nh); T('Klinische Informationen', 17, y + 3, 7, 'normal', [120, 120, 120]);
  doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.text(nlines, 17, y + 7); y += nh + 2;

  R(15, y, 90, 30); R(105, y, 90, 30);
  T('*) Bitte Zutreffendes ankreuzen', 17, y + 4, 7, 'normal', [100, 100, 100]);
  T('Arbeitsunfähig:', 17, y + 10, 9, 'bold');
  R(52, y + 7, 4, 4); if (d.au === 'Ja') T('✓', 52.5, y + 10.5, 8, 'bold'); T('Ja', 57, y + 10, 9);
  R(65, y + 7, 4, 4); if (d.au === 'Nein') T('✓', 65.5, y + 10.5, 8, 'bold'); T('Nein', 70, y + 10, 9);
  T('Rezeptgebührenbefreit:', 17, y + 17, 9, 'bold');
  R(63, y + 14, 4, 4); if (d.rez === 'Ja') T('✓', 63.5, y + 17.5, 8, 'bold'); T('Ja', 68, y + 17, 9);
  R(76, y + 14, 4, 4); if (d.rez === 'Nein') T('✓', 76.5, y + 17.5, 8, 'bold'); T('Nein', 81, y + 17, 9);
  T('Behandlungsbeginn am: ___________', 17, y + 24, 8, 'normal', [100, 100, 100]);
  T('Die vertraglich vorgesehenen Kosten werden übernommen', 107, y + 4, 7, 'normal', [100, 100, 100]);
  T('Datum: ' + d.datum, 107, y + 11, 9, 'bold');
  doc.setLineDashPattern([1, 1], 0); R(107, y + 14, 85, 14, 0.3); doc.setLineDashPattern([], 0);
  T('Stempel und Unterschrift', 135, y + 22, 7, 'normal', [160, 160, 160]); y += 32;

  const sigY = y;
  if (arzt && arzt.stempelDataUrl) { try { doc.addImage(arzt.stempelDataUrl, 'PNG', 10, sigY, 42, 28); } catch { /* ignore */ } }
  if (arzt && arzt.sigDataUrl) { try { doc.addImage(arzt.sigDataUrl, 'PNG', 16, sigY + 5, 34, 18); } catch { /* ignore */ } }
  y = sigY + 32;
  L(15, y, 195, y, 0.3); y += 4;
  T('Stempel und Unterschrift des Arztes/der Ärztin', 15, y, 7, 'normal', [100, 100, 100]);
  T('DSGVO-konform | ' + d.datum, 150, y, 7, 'normal', [150, 150, 150]);

  return doc;
}

export async function persistUeberweisung(patientId, fields, createdBy, documentId) {
  const row = {
    patient_id: patientId,
    datum: fields.datumIso || new Date().toISOString().slice(0, 10),
    kostentraeger: fields.kt || null,
    status_code: fields.status || null,
    von: fields.von || null,
    an: fields.an || '',
    an_adresse: fields.anAdresse || null,
    an_tel: fields.anTel || null,
    fachrichtung: fields.fach || null,
    dringlichkeit: fields.dring || null,
    diagnose: fields.diag || null,
    wegen: fields.wegen || null,
    notizen: fields.notes || null,
    arbeitsunfaehig: !!fields.au,
    rezeptgebuehrenbefreit: !!fields.rez,
    document_id: documentId || null,
    created_by: createdBy || null,
  };
  const { error } = await sb.from('patient_ueberweisungen').insert(row);
  if (error) { console.error('persistUeberweisung failed', error); throw error; }
}
