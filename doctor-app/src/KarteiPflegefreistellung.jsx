import { useState } from 'react';
import { buildPflegefreistellungPdf, persistPflegefreistellung } from './lib/attesteData';
import { getRezeptDoctorInfo, uploadPatientDocument, openPdfAndPrint } from './lib/rezeptData';
import { sendDocumentMessageToPatient } from './lib/patientsData';
import { showToast } from './lib/toast';

const EMPTY = { antragstellerName: '', verwandtschaftsverhaeltnis: '', von: '', bis: '', ort: '' };

// Kartei "Pflegefreistellung" tab (Antrag auf Pflegefreistellung, § 16
// UrlG) -- ported from vendor/kartei-atteste.js's own
// buildPflegefreistellungPdf()/printPflegefreistellung()/
// sendPflegefreistellungToChat(). patient_id is always the CURRENTLY OPEN
// patient (the Angehörige who needed care), never the Antragsteller (the
// working relative applying for leave, stored as free text since they may
// not be a patient here at all).
export default function KarteiPflegefreistellung({ patient, doctorId }) {
  const [fields, setFields] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  function set(key, value) { setFields((f) => ({ ...f, [key]: value })); }

  async function buildAndPersist(documentId) {
    const arzt = await getRezeptDoctorInfo(doctorId);
    const doc = buildPflegefreistellungPdf(patient, fields, arzt);
    await persistPflegefreistellung(patient.id, fields, arzt.fullName, documentId, doctorId);
    return doc;
  }

  async function handlePrint() {
    setBusy(true);
    try {
      const doc = await buildAndPersist(null);
      openPdfAndPrint(doc.output('bloburl'));
      setFields(EMPTY);
      showToast('✓ Bestätigung gedruckt');
    } catch {
      showToast('Drucken fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendToChat() {
    setBusy(true);
    try {
      const arzt = await getRezeptDoctorInfo(doctorId);
      const doc = buildPflegefreistellungPdf(patient, fields, arzt);
      const name = patient.fullName || patient.name || '?';
      const base64Data = doc.output('datauristring').split(',')[1];
      const sizeBytes = Math.round(base64Data.length * 0.75);
      const filename = `Pflegefreistellung_${name.replace(/\s+/g, '_')}_${new Date().toLocaleDateString('de-AT').replace(/\./g, '-')}.pdf`;
      const saved = await uploadPatientDocument(patient.id, {
        category: 'sonstiges', title: 'Bestätigung: Pflegefreistellung', filename, mimeType: 'application/pdf', sizeBytes, base64Data,
      }, doctorId);
      await persistPflegefreistellung(patient.id, fields, arzt.fullName, saved.id, doctorId);
      await sendDocumentMessageToPatient(patient.id, {
        text: 'Bestätigung: Pflegefreistellung ausgestellt', filename, docId: saved.id,
        docSub: 'Pflegefreistellung', msgKey: 'chat.uw.pflegefreistellung', msgParams: {},
      });
      setFields(EMPTY);
      showToast('✓ Bestätigung per Chat gesendet');
    } catch {
      showToast('Senden fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="k-impfung">
      <div className="k-form-card">
        <div className="k-form-card-title">Bestätigung: Pflegefreistellung</div>
        <div className="k-form-section">
          <div className="k-form-label">Zu pflegende Person (Patient/in)</div>
          <div className="k-form-readonly">{patient.fullName || patient.name}</div>
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Antragsteller/in (pflegende, berufstätige Person)</div>
          <input className="k-form-input" placeholder="Vor- und Nachname" value={fields.antragstellerName} onChange={(e) => set('antragstellerName', e.target.value)} />
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Verwandtschaftsverhältnis zum/zur Patient/in</div>
          <input className="k-form-input" placeholder="z.B. Mutter, Vater, Ehepartner/in" value={fields.verwandtschaftsverhaeltnis} onChange={(e) => set('verwandtschaftsverhaeltnis', e.target.value)} />
        </div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Pflege erforderlich von</div>
            <input type="date" className="k-form-input" value={fields.von} onChange={(e) => set('von', e.target.value)} />
          </div>
          <div className="k-form-section">
            <div className="k-form-label">bis</div>
            <input type="date" className="k-form-input" value={fields.bis} onChange={(e) => set('bis', e.target.value)} />
          </div>
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Ausstellungsort</div>
          <input className="k-form-input" placeholder="z.B. Linz" value={fields.ort} onChange={(e) => set('ort', e.target.value)} />
        </div>
        <div className="k-rezept-actions">
          <button className="btn-secondary" type="button" disabled={busy} onClick={handlePrint}>Drucken</button>
          <button className="k-form-save" type="button" disabled={busy} onClick={handleSendToChat}>Per Chat senden</button>
        </div>
      </div>
    </div>
  );
}
