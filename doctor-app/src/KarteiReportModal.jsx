import { useEffect, useMemo, useState } from 'react';
import { getRezeptDoctorInfo, uploadPatientDocument } from './lib/rezeptData';
import { getPatientAnamnese } from './lib/anamneseData';
import { getImpfungenForPatient } from './lib/impfungenData';
import { getVisitsForPatient } from './lib/visitsData';
import { getDocumentsForPatient } from './lib/documentsData';
import { getMkpExamsForPatient } from './lib/mkpData';
import { sendDocumentMessageToPatient } from './lib/patientsData';
import { buildPatientReportPdf, anamneseReportLines, sendReportEmail, logReportSend } from './lib/reportData';
import { showToast } from './lib/toast';

const SECTION_DEFS = [
  { key: 'stamm', label: 'Stammdaten', defaultOn: true },
  { key: 'verlauf', label: 'Verlauf / Krankengeschichte', defaultOn: true },
  { key: 'diagnosen', label: 'Diagnosen', defaultOn: true },
  { key: 'anamnese', label: 'Anamnese', defaultOn: false },
  { key: 'impfung', label: 'Impfungen', defaultOn: false },
  { key: 'mkp', label: 'Mutter-Kind-Pass (MKP)', defaultOn: false },
  { key: 'labor', label: 'Labor-Befunde', defaultOn: false },
  { key: 'dokumente', label: 'Hochgeladene Dokumente (Liste)', defaultOn: false },
];

function defaultSections() {
  return Object.fromEntries(SECTION_DEFS.map((s) => [s.key, s.defaultOn]));
}

// Phase 17 of the doctor.html -> React port: the "Bericht senden" modal
// behind the Kartei's "Als PDF" action (doctor.html's openKarteiReportModal()/
// sendKarteiReport()). Lets the doctor pick à la carte which sections go into
// a one-off PDF, then send it to the patient (chat, their on-file e-mail) or
// an external doctor (free-typed e-mail), download it, or any combination.
// The external-doctor e-mail path carries the SAME two safeguards the vendor
// source added for a real incident (2026-09-25, a typo there once sent real
// health data to the wrong inbox): double-entry confirmation (typed twice,
// pasting the confirm field disabled) and a final "are you sure, here's the
// address" dialog right before the actual send -- the patient's own on-file
// address needs neither, since it's never free-typed here.
export default function KarteiReportModal({ patient, doctorId, onClose }) {
  const [sections, setSections] = useState(defaultSections);
  const [dest, setDest] = useState('patient');
  const [docName, setDocName] = useState('');
  const [docFach, setDocFach] = useState('');
  const [docAdresse, setDocAdresse] = useState('');
  const [docTel, setDocTel] = useState('');
  const [docEmail, setDocEmail] = useState('');
  const [docEmailConfirm, setDocEmailConfirm] = useState('');
  const [sendChat, setSendChat] = useState(true);
  const [sendEmail, setSendEmail] = useState(false);
  const [sendDownload, setSendDownload] = useState(false);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState([]);
  const [confirming, setConfirming] = useState(null);
  const [data, setData] = useState(null);

  useEffect(() => {
    Promise.all([
      getRezeptDoctorInfo(doctorId),
      getPatientAnamnese(patient.id),
      getImpfungenForPatient(patient.id),
      getVisitsForPatient(patient.id),
      getDocumentsForPatient(patient.id),
      getMkpExamsForPatient(patient.id),
    ]).then(([arzt, anamneseData, impfungen, visits, documents, mkpRecords]) => {
      setData({ arzt, anamneseLines: anamneseReportLines(anamneseData, patient.fach), impfungen, visits, documents, mkpRecords });
    });
  }, [patient.id, patient.fach, doctorId]);

  const name = patient.fullName || patient.name || '?';
  const emailMismatch = useMemo(() => dest === 'doctor' && sendEmail && (!docEmail.trim() || docEmail.trim() !== docEmailConfirm.trim()), [dest, sendEmail, docEmail, docEmailConfirm]);
  const emailHint = dest === 'doctor'
    ? (docEmail.trim() ? `(an ${docEmail.trim()})` : '(bitte E-Mail-Adresse oben eintragen)')
    : (patient.email ? `(an ${patient.email})` : '(keine E-Mail-Adresse für diesen Patienten hinterlegt)');

  function toggleSection(key) {
    setSections((s) => ({ ...s, [key]: !s[key] }));
  }

  async function handleSend() {
    if (!Object.values(sections).some(Boolean)) { showToast('Bitte mindestens einen Inhalt auswählen.', 'error'); return; }
    const doChat = dest === 'patient' && sendChat;
    if (!doChat && !sendEmail && !sendDownload) { showToast('Bitte mindestens eine Versandart wählen.', 'error'); return; }
    if (emailMismatch) { showToast('E-Mail-Adressen stimmen nicht überein', 'error'); return; }

    if (dest === 'doctor' && sendEmail) {
      const proceed = await new Promise((resolve) => setConfirming({ email: docEmail.trim(), resolve }));
      if (!proceed) { setResults([{ ok: false, text: 'Versand abgebrochen' }]); return; }
    }

    setSending(true);
    setResults([]);
    try {
      const doc = await buildPatientReportPdf(patient, sections, data.arzt, data);
      const today = new Date().toLocaleDateString('de-AT').replace(/\./g, '-');
      const recipientLabel = dest === 'doctor' ? (docName.trim() || 'Arzt') : name;
      const filename = ('Patientenbericht_' + recipientLabel + '_' + today).replace(/\s+/g, '_') + '.pdf';
      const base64Data = doc.output('datauristring').split(',')[1];
      const sizeBytes = Math.round(base64Data.length * 0.75);
      const out = [];

      if (doChat) {
        const saved = await uploadPatientDocument(patient.id, { category: 'sonstiges', title: 'Patientenbericht', filename, mimeType: 'application/pdf', sizeBytes, base64Data }, doctorId);
        await sendDocumentMessageToPatient(patient.id, { text: 'Patientenbericht', filename, docId: saved.id, docSub: 'Patientenbericht', msgKey: 'chat.report.sent', msgParams: {} });
        out.push({ ok: true, text: 'Per Chat gesendet' });
      }

      if (sendEmail) {
        const targetEmail = dest === 'doctor' ? docEmail.trim() : (patient.email || '');
        if (!targetEmail) {
          out.push({ ok: false, text: 'Keine E-Mail-Adresse angegeben' });
        } else {
          try {
            const fromName = data.arzt.fullName || '';
            const signatureLine = fromName ? `\n\nMit freundlichen Grüßen\n${fromName}` : '';
            await sendReportEmail({
              toEmail: targetEmail,
              subject: 'Ihr Patientenbericht — Smartordi',
              bodyText: 'Im Anhang finden Sie den angeforderten Patientenbericht.' + signatureLine,
              filename, pdfBase64: base64Data, fromName,
            });
            out.push({ ok: true, text: 'Per E-Mail gesendet an ' + targetEmail });
            await logReportSend(patient.id, dest, targetEmail, sections, doctorId);
          } catch {
            out.push({ ok: false, text: 'E-Mail-Versand fehlgeschlagen' });
          }
        }
      }

      if (sendDownload) {
        doc.save(filename);
        out.push({ ok: true, text: 'PDF heruntergeladen' });
      }

      setResults(out);
      const allOk = out.every((r) => r.ok);
      showToast(allOk ? 'Bericht gesendet' : 'Teilweise gesendet — siehe Details', allOk ? 'success' : 'error');
      if (allOk) onClose();
    } catch {
      showToast('Senden fehlgeschlagen', 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-overlay" style={{ zIndex: 1200 }}>
      <div className="modal" style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <div className="modal-title">Bericht senden</div>
          <button className="modal-close" type="button" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label className="form-label">Inhalte auswählen</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {SECTION_DEFS.map((s) => (
                <label key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={sections[s.key]} onChange={() => toggleSection(s.key)} /> {s.label}
                </label>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Empfänger</label>
            <div style={{ display: 'flex', gap: 16, marginBottom: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input type="radio" name="rptDest" checked={dest === 'patient'} onChange={() => setDest('patient')} /> Der Patient/die Patientin selbst
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input type="radio" name="rptDest" checked={dest === 'doctor'} onChange={() => setDest('doctor')} /> Externer Arzt/Ärztin
              </label>
            </div>
            {dest === 'doctor' && (
              <div>
                <div className="form-group"><label className="form-label">Name</label><input className="form-input" placeholder="z.B. Dr. Klaus Weber" value={docName} onChange={(e) => setDocName(e.target.value)} /></div>
                <div className="form-group"><label className="form-label">Fachrichtung</label><input className="form-input" placeholder="z.B. Allgemeinmedizin" value={docFach} onChange={(e) => setDocFach(e.target.value)} /></div>
                <div className="form-group"><label className="form-label">Adresse</label><input className="form-input" placeholder="z.B. Hauptstraße 1, 4020 Linz" value={docAdresse} onChange={(e) => setDocAdresse(e.target.value)} /></div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <div className="form-group" style={{ flex: 1 }}><label className="form-label">Telefon</label><input className="form-input" placeholder="+43 ..." value={docTel} onChange={(e) => setDocTel(e.target.value)} /></div>
                  <div className="form-group" style={{ flex: 1 }}><label className="form-label">E-Mail</label><input className="form-input" type="email" value={docEmail} onChange={(e) => setDocEmail(e.target.value)} /></div>
                </div>
                <div className="form-group">
                  <label className="form-label">E-Mail-Adresse bestätigen</label>
                  <input className="form-input" type="email" value={docEmailConfirm} onChange={(e) => setDocEmailConfirm(e.target.value)} onPaste={(e) => e.preventDefault()} />
                  {sendEmail && docEmailConfirm.trim() && emailMismatch && (
                    <div style={{ color: '#dc2626', fontSize: 12, marginTop: 4 }}>Die E-Mail-Adressen stimmen nicht überein.</div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">Versandart</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {dest === 'patient' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={sendChat} onChange={(e) => setSendChat(e.target.checked)} /> Per Chat senden
                </label>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} /> Per E-Mail senden <span style={{ color: '#94a3b8', fontWeight: 400 }}>{emailHint}</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={sendDownload} onChange={(e) => setSendDownload(e.target.checked)} /> Zusätzlich als PDF herunterladen
              </label>
            </div>
          </div>

          {results.length > 0 && (
            <div style={{ fontSize: 12 }}>
              {results.map((r, i) => <div key={i} style={{ color: r.ok ? '#16a34a' : '#dc2626' }}>{r.text}</div>)}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" type="button" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" type="button" disabled={sending || emailMismatch || !data} onClick={handleSend}>{sending ? 'Wird gesendet...' : 'Senden'}</button>
        </div>
      </div>

      {confirming && (
        <div className="modal-overlay" style={{ zIndex: 1300 }}>
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-header"><div className="modal-title">Bericht per E-Mail senden?</div></div>
            <div className="modal-body">
              <p style={{ fontSize: 13.5, marginBottom: 10 }}>Sie senden gleich sensible Gesundheitsdaten an diese Adresse:</p>
              <p style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{confirming.email}</p>
              <p style={{ fontSize: 12.5, color: '#64748b', marginTop: 10 }}>Bitte prüfen Sie die Adresse sorgfältig, bevor Sie fortfahren.</p>
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" type="button" onClick={() => { const r = confirming.resolve; setConfirming(null); r(false); }}>Abbrechen</button>
              <button className="btn-primary" type="button" onClick={() => { const r = confirming.resolve; setConfirming(null); r(true); }}>Ja, senden</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
