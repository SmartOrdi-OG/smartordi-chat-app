import { jsPDF } from 'jspdf';
import { sb } from './supabase';
import { ANAMNESE_COMMON_SECTIONS, ANAMNESE_GFB_QUESTIONS, anamneseSpecialtyInfo } from './anamneseSchema';
import { MKP_EXAMS } from './mkpExams';
import { DOCUMENT_CATEGORY_LABEL } from './documentsData';

// Phase 17 of the doctor.html -> React port: "Bericht senden" (the "Als
// PDF" Kartei action) and "Als CSV", ported from doctor.html's
// buildPatientReportPdf()/sendKarteiReport()/exportPatientCsv(). Unlike
// every other Kartei tab so far, this one's email path is NOT decorative
// (contrast Überweisung's dropped "E-Mail senden" checkbox, which never
// called anything real) -- send-report-email is a genuine, already-
// deployed Edge Function (also used by doctor.html itself), so every
// security behavior the vendor source added around it is preserved
// faithfully here too: double-entry e-mail confirmation and a last
// "are you sure" dialog for the external-doctor destination (see
// KarteiReportModal.jsx), and a durable patient_report_sends audit row
// (supabase/phase85_patient_report_send_log.sql, already applied -- same
// production schema every other phase's table has turned out to be).

function csvEscape(value) {
  const s = String(value ?? '');
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function exportPatientCsv(patient, impfungen, visits) {
  const name = patient.fullName || patient.name || '';
  const nameParts = name.trim().split(/\s+/);
  const vorname = nameParts[0] || '';
  const nachname = nameParts.slice(1).join(' ') || '';
  const impfungenStr = (impfungen || []).map((i) => i.vaccineName + ':' + i.datum).join('; ');
  const visitsStr = (visits || []).map((v) => v.visit_date + '|' + v.visit_type + '|' + (v.diagnose || '')).join('; ');
  const krankengeschichte = patient.legacyHistory || visitsStr || '';
  const headers = ['Vorname', 'Nachname', 'Geburtsdatum', 'SVNr', 'Versicherung', 'Telefon', 'Adresse', 'Diagnosen', 'Allergien', 'Blutgruppe', 'Impfungen', 'Krankengeschichte'];
  const row = [vorname, nachname, patient.dob || '', patient.svnr || '', patient.versicherung || '', patient.tel || '', patient.adresse || '', patient.diagnosen || '', patient.allergie || '', patient.blutgruppe || '', impfungenStr, krankengeschichte];
  const csv = headers.map(csvEscape).join(',') + '\n' + row.map(csvEscape).join(',');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = ('Patient_' + nachname + '_' + vorname + '.csv').replace(/\s+/g, '_');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Flattened "label: value" / GFB-flag strings -- same information
// KarteiAnamnese.jsx's SectionRows/collectGfbFlags render as JSX rows, just
// as plain lines for the PDF instead (jsPDF draws text, not components).
export function anamneseReportLines(data, fach) {
  if (!data) return [];
  const lines = [];
  const specialty = anamneseSpecialtyInfo(fach);
  const sections = [...ANAMNESE_COMMON_SECTIONS, ...specialty.sections.filter((s) => !s.gfb)];
  sections.forEach((section) => {
    (section.blocks || []).forEach((block) => {
      if (block.kind === 'checkboxes') {
        block.items.filter((item) => data[item.key]).forEach((item) => lines.push(`${section.title}: ${item.label}`));
        return;
      }
      if (block.kind === 'subheader') return;
      const fields = block.kind === 'grid' ? block.fields : [block];
      fields.forEach((field) => {
        const raw = data[field.key];
        if (!raw || !String(raw).trim()) return;
        const looksLikeLabel = field.placeholder && !/^z\.B\./i.test(field.placeholder);
        const fallbackLabel = looksLikeLabel ? field.placeholder.replace(/\.\.\.$/, '') : section.title;
        if (field.kind === 'select') {
          const opt = (field.options || []).find((o) => o.value === raw);
          lines.push(`${field.label || fallbackLabel}: ${opt ? opt.label : raw}`);
        } else {
          lines.push(`${field.label || fallbackLabel}: ${raw}`);
        }
      });
    });
  });
  if (specialty.sections.some((s) => s.gfb)) {
    ANAMNESE_GFB_QUESTIONS.forEach((q) => {
      if (data[q.key] !== 'Ja') return;
      const detail = (data[q.key + '.detail'] || '').trim();
      lines.push(detail ? `${q.question} — ${detail}` : q.question);
    });
  }
  return lines;
}

function drawHelpers(doc) {
  const T = (text, x, y, size = 10, style = 'normal', color = [0, 0, 0]) => {
    doc.setFontSize(size); doc.setFont('helvetica', style); doc.setTextColor(...color); doc.text(String(text ?? ''), x, y);
  };
  const L = (x1, y1, x2, y2, w = 0.3) => { doc.setLineWidth(w); doc.line(x1, y1, x2, y2); };
  const R = (x, y, w, h, lw = 0.3) => { doc.setLineWidth(lw); doc.rect(x, y, w, h); };
  return { T, L, R };
}

// `extra` bundles whatever the selected sections need, pre-fetched by the
// caller (KarteiReportModal) -- visits/anamneseData/impfungen/mkpRecords/
// documents -- so this stays a pure PDF-drawing function, same split as
// every other buildXPdf() in this project.
export async function buildPatientReportPdf(patient, sections, arzt, extra) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const { T, L, R } = drawHelpers(doc);
  const ensureSpace = (yy, needed = 20) => { if (yy + needed > 270) { doc.addPage(); return 15; } return yy; };

  const name = patient.fullName || patient.name || '—';
  const today = new Date().toLocaleDateString('de-AT');
  const age = patient.dob ? new Date().getFullYear() - new Date(patient.dob).getFullYear() : null;
  const dobFmt = patient.dob ? new Date(patient.dob).toLocaleDateString('de-AT') : '—';

  let y = 15;
  T('PATIENTENBERICHT', 15, 14, 18, 'bold', [30, 64, 175]);
  T('Österreich · DSGVO-konform', 150, 10, 8, 'normal', [120, 120, 120]);
  T(today, 150, 16, 9, 'normal', [120, 120, 120]);
  doc.setDrawColor(30, 64, 175); L(10, 20, 200, 20, 0.6);
  y = 28;

  R(10, y, 90, 22);
  T('Übermittelnde Ärztin:', 13, y + 6, 8, 'normal', [120, 120, 120]);
  T(arzt.fullName || '—', 13, y + 12, 11, 'bold');
  T((arzt.fach || '—') + ' · ' + (arzt.adresse || '—'), 13, y + 18, 8);

  R(105, y, 95, 22);
  T('Patient/in:', 108, y + 6, 8, 'normal', [120, 120, 120]);
  T(name, 108, y + 12, 11, 'bold');
  T('SV-Nr: ' + (patient.svnr || '—') + '  Geb: ' + dobFmt + (age ? ' (' + age + ' J.)' : ''), 108, y + 18, 8);
  y += 30;

  if (sections.stamm) {
    y = ensureSpace(y);
    T('Stammdaten', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    T('Versicherung: ' + (patient.versicherung || '—'), 13, y, 9);
    T('Telefon: ' + (patient.tel || '—'), 110, y, 9); y += 6;
    T('Adresse: ' + (patient.adresse || '—'), 13, y, 9);
    T('Blutgruppe: ' + (patient.blutgruppe || '—'), 110, y, 9); y += 10;
  }

  if (sections.diagnosen) {
    y = ensureSpace(y);
    T('Diagnosen', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    T(patient.diagnosen || 'Keine erfasst', 13, y, 9); y += 10;
    if (patient.allergie) {
      doc.setFillColor(254, 242, 242); doc.rect(10, y - 5, 190, 9, 'F');
      T(patient.allergie, 13, y, 10, 'bold', [220, 38, 38]); y += 10;
    }
  }

  if (sections.anamnese) {
    y = ensureSpace(y, 30);
    T('Anamnese', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    const lines = extra.anamneseLines || [];
    if (!lines.length) { T('Keine Angaben erfasst', 13, y, 9); y += 8; }
    else {
      lines.forEach((line) => {
        const wrapped = doc.splitTextToSize('• ' + line, 185);
        y = ensureSpace(y, wrapped.length * 4.5 + 2);
        doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(0, 0, 0);
        doc.text(wrapped, 13, y); y += wrapped.length * 4.5 + 1.5;
      });
      y += 4;
    }
  }

  if (sections.impfung) {
    y = ensureSpace(y);
    T('Impfungen', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    const list = extra.impfungen || [];
    if (!list.length) { T('Keine erfasst', 13, y, 9); y += 8; }
    else {
      list.forEach((imp) => {
        y = ensureSpace(y, 8);
        const datumFmt = imp.datum ? new Date(imp.datum).toLocaleDateString('de-AT') : '—';
        T('• ' + imp.vaccineName + (imp.doseLabel ? ' (' + imp.doseLabel + ')' : '') + ' — ' + datumFmt, 13, y, 9); y += 6;
      });
      y += 2;
    }
  }

  if (sections.mkp) {
    y = ensureSpace(y);
    T('Mutter-Kind-Pass (MKP)', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    const mkpRecords = extra.mkpRecords || [];
    const completedExams = MKP_EXAMS.map((exam) => ({ exam, record: mkpRecords.find((r) => r.examKey === exam.key) })).filter((x) => x.record && x.record.completedAt);
    if (!completedExams.length) { T('Keine Untersuchungen erfasst', 13, y, 9); y += 8; }
    else {
      completedExams.forEach(({ exam, record }) => {
        y = ensureSpace(y, 14);
        const df = new Date(record.completedAt).toLocaleDateString('de-AT');
        T(exam.title + ' (' + exam.ageLabel + ') — ' + df, 13, y, 9, 'bold'); y += 5;
        const data = record.data || {};
        const parts = exam.fields.map((f) => {
          const v = data[f.id];
          if (v === null || v === undefined || v === '') return null;
          if (f.type === 'check') return v === true ? f.label : null;
          if (f.type === 'yn') return f.label + ': ' + (v === 'ja' ? 'Ja' : 'Nein');
          if (f.type === 'status') return f.label + ': ' + (v === 'auffaellig' ? 'Auffällig' : 'Unauffällig');
          return f.label + ': ' + v;
        }).filter(Boolean);
        if (!parts.length) { T('Keine Angaben', 16, y, 8, 'normal', [150, 150, 150]); y += 6; }
        else {
          const wrapped = doc.splitTextToSize(parts.join('   |   '), 182);
          y = ensureSpace(y, wrapped.length * 4.2 + 2);
          doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(60, 60, 60);
          doc.text(wrapped, 16, y); y += wrapped.length * 4.2 + 4;
        }
      });
      y += 2;
    }
  }

  if (sections.labor) {
    y = ensureSpace(y);
    T('Labor-Befunde', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    const laborDocs = (extra.documents || []).filter((d) => d.category === 'befund');
    if (!laborDocs.length) { T('Keine erfasst', 13, y, 9); y += 8; }
    else {
      laborDocs.forEach((d) => {
        y = ensureSpace(y, 8);
        const df = new Date(d.created_at).toLocaleDateString('de-AT');
        T('• ' + d.title + ' — ' + df + (d.body_text ? '' : ' (PDF hochgeladen)'), 13, y, 9); y += 6;
      });
      y += 2;
    }
  }

  if (sections.dokumente) {
    y = ensureSpace(y);
    T('Hochgeladene Dokumente', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    const allDocs = extra.documents || [];
    if (!allDocs.length) { T('Keine erfasst', 13, y, 9); y += 8; }
    else {
      allDocs.forEach((d) => {
        y = ensureSpace(y, 8);
        const df = new Date(d.created_at).toLocaleDateString('de-AT');
        T('• ' + d.title + ' (' + (DOCUMENT_CATEGORY_LABEL[d.category] || d.category) + ') — ' + df, 13, y, 9); y += 6;
      });
      y += 2;
    }
  }

  if (sections.verlauf) {
    y = ensureSpace(y, 30);
    T('Krankengeschichte / Verlauf', 10, y, 11, 'bold'); y += 2; L(10, y, 200, y); y += 6;
    const visitsText = (extra.visits || []).map((v) => {
      const df = new Date(v.visit_date).toLocaleDateString('de-AT');
      return df + ' — ' + v.visit_type + ': ' + (v.diagnose || '');
    }).join('\n');
    const history = patient.legacyHistory || visitsText || 'Keine Einträge';
    const lines = doc.splitTextToSize(history, 185);
    y = ensureSpace(y, lines.length * 4.5 + 8);
    doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(0, 0, 0); doc.text(lines, 13, y);
    y += lines.length * 4.5 + 8;
  }

  y = ensureSpace(y, 40);
  const sigY = y;
  if (arzt.stempelDataUrl) { try { doc.addImage(arzt.stempelDataUrl, 'PNG', 10, sigY, 42, 28); } catch { /* ignore */ } }
  if (arzt.sigDataUrl) { try { doc.addImage(arzt.sigDataUrl, 'PNG', 16, sigY + 5, 34, 18); } catch { /* ignore */ } }
  y = sigY + 32;
  L(15, y, 195, y, 0.3); y += 4;
  T('Stempel und Unterschrift des Arztes/der Ärztin', 15, y, 7, 'normal', [100, 100, 100]);
  T('DSGVO-konform | ' + today, 150, y, 7, 'normal', [150, 150, 150]);

  return doc;
}

export async function sendReportEmail({ toEmail, subject, bodyText, filename, pdfBase64, fromName }) {
  const { error } = await sb.functions.invoke('send-report-email', {
    region: 'eu-central-1',
    body: { toEmail, subject, bodyText, filename, pdfBase64, fromName },
  });
  if (error) throw error;
}

// supabase/phase85_patient_report_send_log.sql, already applied (practice-
// scoped RLS, insert-only -- see the migration's own header for why there's
// deliberately no update/delete policy). Best-effort: a logging failure
// must never surface as if the e-mail send itself had failed.
export async function logReportSend(patientId, destType, toEmail, sections, sentBy) {
  try {
    const { error } = await sb.from('patient_report_sends').insert({
      patient_id: patientId, sent_by: sentBy || null, sent_to_email: toEmail,
      destination_type: destType, sections,
    });
    if (error) console.error('logReportSend failed', error);
  } catch (e) {
    console.error('logReportSend failed', e);
  }
}
