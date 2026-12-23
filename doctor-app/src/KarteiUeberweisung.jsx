import { useState } from 'react';
import {
  buildUeberweisungPdf, persistUeberweisung,
  UEBERWEISUNG_KOSTENTRAEGER, UEBERWEISUNG_STATUS, UEBERWEISUNG_DRINGLICHKEIT,
} from './lib/ueberweisungData';
import { getRezeptDoctorInfo, uploadPatientDocument, openPdfAndPrint } from './lib/rezeptData';
import { sendDocumentMessageToPatient } from './lib/patientsData';
import { showToast } from './lib/toast';

function emptyForm(initialFach, initialAn) {
  return {
    kt: 'ÖGK', status: '1', an: initialAn || '', anAdresse: '', anTel: '', fach: initialFach || '', dring: 'Normal',
    diag: '', wegen: '', notes: '', au: false, rez: false, datumIso: '',
  };
}

// Kartei "Überweisung" tab (ÖGK referral form) -- ported from vendor/
// kartei-rezept-ueberweisung.js's own buildUeberweisungPdf()/
// downloadUwPDF()/handleUwSend(). Skips the original's live HTML A4
// preview modal (buildUwA4()) and its "E-Mail senden" checkbox (never
// actually sent an email, purely cosmetic) -- same simplification already
// made for Rezept/Atteste, which also build the PDF directly instead of
// previewing it first.
export default function KarteiUeberweisung({ patient, doctorId, initialFach, initialAn }) {
  const [form, setForm] = useState(() => emptyForm(initialFach, initialAn));
  const [busy, setBusy] = useState(false);

  function set(key, value) { setForm((f) => ({ ...f, [key]: value })); }

  function fieldsForPdf() {
    return { ...form, von: null };
  }

  async function buildDoc(arzt) {
    return buildUeberweisungPdf(patient, fieldsForPdf(), arzt);
  }

  async function handlePrint() {
    if (!form.an.trim()) { showToast('Bitte "Überweisung an" angeben.', 'error'); return; }
    setBusy(true);
    try {
      const arzt = await getRezeptDoctorInfo(doctorId);
      const doc = await buildDoc(arzt);
      openPdfAndPrint(doc.output('bloburl'));
      await persistUeberweisung(patient.id, { ...form, von: arzt.fullName }, arzt.fullName, null);
      setForm(emptyForm());
      showToast('Überweisung gedruckt');
    } catch {
      showToast('Drucken fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendToChat() {
    if (!form.an.trim()) { showToast('Bitte "Überweisung an" angeben.', 'error'); return; }
    setBusy(true);
    try {
      const arzt = await getRezeptDoctorInfo(doctorId);
      const doc = await buildDoc(arzt);
      const name = patient.fullName || patient.name || '?';
      const base64Data = doc.output('datauristring').split(',')[1];
      const sizeBytes = Math.round(base64Data.length * 0.75);
      const filename = `Überweisung_${name.replace(/\s+/g, '_')}_${new Date().toLocaleDateString('de-AT').replace(/\./g, '-')}.pdf`;
      const saved = await uploadPatientDocument(patient.id, {
        category: 'ueberweisung', title: 'Überweisung an ' + form.an, filename, mimeType: 'application/pdf', sizeBytes, base64Data,
      }, doctorId);
      await persistUeberweisung(patient.id, { ...form, von: arzt.fullName }, arzt.fullName, saved.id);
      await sendDocumentMessageToPatient(patient.id, {
        text: `Überweisung → ${form.an} (${form.fach}) · ${form.dring}`, filename, docId: saved.id,
        docSub: `${form.fach} · ${form.dring}`, msgKey: 'chat.uw.ueberweisung', msgParams: { an: form.an, fach: form.fach, dring: form.dring },
      });
      setForm(emptyForm());
      showToast('Überweisung per Chat gesendet');
    } catch {
      showToast('Senden fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="k-impfung">
      <div className="k-form-card">
        <div className="k-form-card-title">Überweisung ausstellen</div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Kostenträger</div>
            <select className="k-form-input" value={form.kt} onChange={(e) => set('kt', e.target.value)}>
              {UEBERWEISUNG_KOSTENTRAEGER.map((kt) => <option key={kt}>{kt}</option>)}
            </select>
          </div>
          <div className="k-form-section">
            <div className="k-form-label">Status</div>
            <select className="k-form-input" value={form.status} onChange={(e) => set('status', e.target.value)}>
              {UEBERWEISUNG_STATUS.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
            </select>
          </div>
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Überweisung an</div>
          <input className="k-form-input" placeholder="z.B. Dr. Müller / Krankenhaus" value={form.an} onChange={(e) => set('an', e.target.value)} />
        </div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Anschrift (Arzt/Krankenhaus)</div>
            <input className="k-form-input" value={form.anAdresse} onChange={(e) => set('anAdresse', e.target.value)} />
          </div>
          <div className="k-form-section">
            <div className="k-form-label">Telefon (Arzt/Krankenhaus)</div>
            <input className="k-form-input" value={form.anTel} onChange={(e) => set('anTel', e.target.value)} />
          </div>
        </div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Fachrichtung</div>
            <input className="k-form-input" placeholder="z.B. Kardiologie" value={form.fach} onChange={(e) => set('fach', e.target.value)} />
          </div>
          <div className="k-form-section">
            <div className="k-form-label">Dringlichkeit</div>
            <select className="k-form-input" value={form.dring} onChange={(e) => set('dring', e.target.value)}>
              {UEBERWEISUNG_DRINGLICHKEIT.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Diagnose</div>
          <input className="k-form-input" value={form.diag} onChange={(e) => set('diag', e.target.value)} />
        </div>
        <div className="k-form-section">
          <div className="k-form-label">wegen</div>
          <input className="k-form-input" value={form.wegen} onChange={(e) => set('wegen', e.target.value)} />
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Klinische Informationen</div>
          <textarea className="k-form-input" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} style={{ resize: 'none' }} />
        </div>
        <label className="k-rezept-befreit">
          <input type="checkbox" checked={form.au} onChange={(e) => set('au', e.target.checked)} /> Arbeitsunfähig
        </label>
        <label className="k-rezept-befreit">
          <input type="checkbox" checked={form.rez} onChange={(e) => set('rez', e.target.checked)} /> Rezeptgebührenbefreit
        </label>
        <div className="k-rezept-actions">
          <button className="btn-secondary" type="button" disabled={busy} onClick={handlePrint}>Drucken</button>
          <button className="k-form-save" type="button" disabled={busy} onClick={handleSendToChat}>Per Chat senden</button>
        </div>
      </div>
    </div>
  );
}
