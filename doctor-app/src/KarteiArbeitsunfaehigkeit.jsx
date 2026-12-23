import { useState } from 'react';
import { buildArbeitsunfaehigkeitPdf, persistArbeitsunfaehigkeit } from './lib/attesteData';
import { getRezeptDoctorInfo, uploadPatientDocument, openPdfAndPrint } from './lib/rezeptData';
import { sendDocumentMessageToPatient } from './lib/patientsData';
import { showToast } from './lib/toast';

function emptyFields(patient) {
  return {
    von: '', bis: '', grund: 'Krankheit', krankenstandsadresse: patient.adresse || '',
    bettruhe: false, ausgehzeitVon: '', ausgehzeitBis: '',
    versicherungstraeger: patient.versicherung || '', versicherungsnummer: patient.svnr || '',
  };
}

// Kartei "Arbeitsunfähigkeit" tab (Arbeitsunfähigkeitsmeldung /
// Krankenstandsbestätigung) -- ported from vendor/kartei-atteste.js's own
// buildArbeitsunfaehigkeitPdf()/printArbeitsunfaehigkeit()/
// sendArbeitsunfaehigkeitToChat().
export default function KarteiArbeitsunfaehigkeit({ patient, doctorId }) {
  const [fields, setFields] = useState(() => emptyFields(patient));
  const [busy, setBusy] = useState(false);

  function set(key, value) { setFields((f) => ({ ...f, [key]: value })); }

  async function buildAndPersist(documentId) {
    const arzt = await getRezeptDoctorInfo(doctorId);
    const doc = buildArbeitsunfaehigkeitPdf(patient, fields, arzt);
    await persistArbeitsunfaehigkeit(patient.id, fields, arzt.fullName, documentId, doctorId);
    return doc;
  }

  async function handlePrint() {
    setBusy(true);
    try {
      const doc = await buildAndPersist(null);
      openPdfAndPrint(doc.output('bloburl'));
      setFields(emptyFields(patient));
      showToast('✓ Meldung gedruckt');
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
      const doc = buildArbeitsunfaehigkeitPdf(patient, fields, arzt);
      const name = patient.fullName || patient.name || '?';
      const base64Data = doc.output('datauristring').split(',')[1];
      const sizeBytes = Math.round(base64Data.length * 0.75);
      const filename = `Arbeitsunfaehigkeit_${name.replace(/\s+/g, '_')}_${new Date().toLocaleDateString('de-AT').replace(/\./g, '-')}.pdf`;
      const saved = await uploadPatientDocument(patient.id, {
        category: 'sonstiges', title: 'Arbeitsunfähigkeitsmeldung', filename, mimeType: 'application/pdf', sizeBytes, base64Data,
      }, doctorId);
      await persistArbeitsunfaehigkeit(patient.id, fields, arzt.fullName, saved.id, doctorId);
      await sendDocumentMessageToPatient(patient.id, {
        text: 'Arbeitsunfähigkeitsmeldung ausgestellt', filename, docId: saved.id,
        docSub: 'Krankenstandsbestätigung', msgKey: 'chat.uw.attest', msgParams: {},
      });
      setFields(emptyFields(patient));
      showToast('✓ Meldung per Chat gesendet');
    } catch {
      showToast('Senden fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="k-impfung">
      <div className="k-form-card">
        <div className="k-form-card-title">Arbeitsunfähigkeitsmeldung</div>
        <div className="k-form-section">
          <div className="k-form-label">Patient/in</div>
          <div className="k-form-readonly">{patient.fullName || patient.name}</div>
        </div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Arbeitsunfähig von</div>
            <input type="date" className="k-form-input" value={fields.von} onChange={(e) => set('von', e.target.value)} />
          </div>
          <div className="k-form-section">
            <div className="k-form-label">bis</div>
            <input type="date" className="k-form-input" value={fields.bis} onChange={(e) => set('bis', e.target.value)} />
          </div>
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Grund</div>
          <input className="k-form-input" value={fields.grund} onChange={(e) => set('grund', e.target.value)} />
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Krankenstandsadresse</div>
          <input className="k-form-input" placeholder="Adresse während des Krankenstands" value={fields.krankenstandsadresse} onChange={(e) => set('krankenstandsadresse', e.target.value)} />
        </div>
        <label className="k-mkp-check-row" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 12px', marginBottom: 12 }}>
          <input type="checkbox" checked={fields.bettruhe} onChange={(e) => set('bettruhe', e.target.checked)} /> Bettruhe erforderlich
        </label>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Ausgehzeit von (falls erlaubt)</div>
            <input className="k-form-input" placeholder="z.B. 10:00" value={fields.ausgehzeitVon} onChange={(e) => set('ausgehzeitVon', e.target.value)} />
          </div>
          <div className="k-form-section">
            <div className="k-form-label">bis</div>
            <input className="k-form-input" placeholder="z.B. 12:00" value={fields.ausgehzeitBis} onChange={(e) => set('ausgehzeitBis', e.target.value)} />
          </div>
        </div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Versicherungsträger</div>
            <input className="k-form-input" value={fields.versicherungstraeger} onChange={(e) => set('versicherungstraeger', e.target.value)} />
          </div>
          <div className="k-form-section">
            <div className="k-form-label">Versicherungsnummer</div>
            <input className="k-form-input" value={fields.versicherungsnummer} onChange={(e) => set('versicherungsnummer', e.target.value)} />
          </div>
        </div>
        <div className="k-rezept-actions">
          <button className="btn-secondary" type="button" disabled={busy} onClick={handlePrint}>Drucken</button>
          <button className="k-form-save" type="button" disabled={busy} onClick={handleSendToChat}>Per Chat senden</button>
        </div>
      </div>
    </div>
  );
}
