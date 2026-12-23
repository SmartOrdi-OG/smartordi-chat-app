import { useEffect, useMemo, useState } from 'react';
import { MEDIKAMENT_KATEGORIEN, medikamenteForCategory } from './lib/medikamenteData';
import { deriveAllergyText, detectMedicationAlerts } from './lib/medicationAlerts';
import { getPatientAnamnese } from './lib/anamneseData';
import { getRezeptDoctorInfo, createPatientRezept, uploadPatientDocument, openPdfAndPrint, buildRezeptPdf } from './lib/rezeptData';
import { sendDocumentMessageToPatient } from './lib/patientsData';
import { showToast } from './lib/toast';

const EMPTY_MED = { med: '', kategorie: 'alle', pack: '1', dose: '' };

function emptyForm() {
  return { med1: { ...EMPTY_MED }, med2: { ...EMPTY_MED }, med3: { ...EMPTY_MED }, med4: { ...EMPTY_MED }, notes: '', befreit: false };
}

function MedikamentBlock({ label, value, onChange, muted }) {
  const options = useMemo(() => medikamenteForCategory(value.kategorie), [value.kategorie]);
  const listId = `rz-med-list-${label.replace(/\s+/g, '-')}`;
  return (
    <div className="k-form-card">
      <div className="k-form-card-title" style={muted ? { color: '#64748b' } : undefined}>{label}</div>
      <div className="k-form-section">
        <div className="k-form-label">Medikament / Wirkstoff</div>
        <select className="k-form-input" value={value.kategorie} onChange={(e) => onChange({ ...value, kategorie: e.target.value })} style={{ marginBottom: 6 }}>
          {MEDIKAMENT_KATEGORIEN.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
        </select>
        <input
          className="k-form-input" list={listId} placeholder="z.B. Amoxicillin 500mg"
          value={value.med} onChange={(e) => onChange({ ...value, med: e.target.value })}
        />
        <datalist id={listId}>
          {options.map((m) => <option key={m.name} value={m.name} />)}
        </datalist>
      </div>
      <div className="k-form-row">
        <div className="k-form-section">
          <div className="k-form-label">Packungsanzahl</div>
          <input className="k-form-input" type="number" min="1" max="10" value={value.pack} onChange={(e) => onChange({ ...value, pack: e.target.value })} />
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Dosierung</div>
          <input className="k-form-input" placeholder="3x täglich" value={value.dose} onChange={(e) => onChange({ ...value, dose: e.target.value })} />
        </div>
      </div>
    </div>
  );
}

// Phase 9 of the doctor.html -> React port: Kartei's "Rezept" tab
// (österreichisches Kassenrezept), ported from vendor/kartei-rezept-
// ueberweisung.js + vendor/cdss-medication-alerts.js. Builds the same
// jsPDF Kassenrezept layout and offers the same two actions -- Drucken
// (physical print, patient present) and Per Chat senden (uploads the PDF
// to the patient's own chat instead) -- both persisting the same
// structured patient_rezepte row either way. The Überweisung (referral)
// tab living alongside this one in doctor.html stays deferred, as does
// doctor-side stamp/signature upload (arzt.stempelDataUrl/sigDataUrl come
// back empty until that exists, same as a doctor who simply never
// uploaded one in doctor.html itself).
export default function KarteiRezept({ patient, doctorId }) {
  const [form, setForm] = useState(emptyForm);
  const [medSlots, setMedSlots] = useState(2);
  const [allergieText, setAllergieText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm(emptyForm());
    setMedSlots(2);
    let cancelled = false;
    getPatientAnamnese(patient.id).then((anamnese) => {
      if (cancelled) return;
      setAllergieText(deriveAllergyText({ allergie: patient.allergie, anamnese }));
    });
    return () => { cancelled = true; };
  }, [patient.id]);

  const alerts = useMemo(
    () => detectMedicationAlerts([form.med1.med, form.med2.med, form.med3.med, form.med4.med], allergieText),
    [form.med1.med, form.med2.med, form.med3.med, form.med4.med, allergieText],
  );

  const age = patient.dob ? new Date().getFullYear() - new Date(patient.dob).getFullYear() : null;
  const dobFmt = patient.dob ? new Date(patient.dob).toLocaleDateString('de-AT') : null;

  function updateMed(key, next) {
    setForm((f) => ({ ...f, [key]: next }));
  }

  function fieldsForPdf() {
    const meds = [form.med1, form.med2, form.med3, form.med4];
    return meds.map((m) => ({ med: m.med, pack: m.pack || '1', dose: m.dose }));
  }

  function rawFields() {
    return {
      med1: form.med1.med, pack1: form.med1.pack, dose1: form.med1.dose,
      med2: form.med2.med, pack2: form.med2.pack, dose2: form.med2.dose,
      med3: form.med3.med, pack3: form.med3.pack, dose3: form.med3.dose,
      med4: form.med4.med, pack4: form.med4.pack, dose4: form.med4.dose,
      notes: form.notes, befreit: form.befreit,
    };
  }

  function hasAnyMed() {
    return [form.med1, form.med2, form.med3, form.med4].some((m) => m.med.trim());
  }

  async function handlePrint() {
    if (!hasAnyMed()) { showToast('Bitte mindestens ein Medikament eingeben.', 'error'); return; }
    setBusy(true);
    try {
      const arzt = await getRezeptDoctorInfo(doctorId);
      const doc = buildRezeptPdf({
        patient: { name: patient.fullName || patient.name, svnr: patient.svnr, dob: dobFmt },
        arzt, medikamente: fieldsForPdf(), notes: form.notes, befreit: form.befreit,
      });
      openPdfAndPrint(doc.output('bloburl'));
      await createPatientRezept(patient.id, rawFields(), doctorId, null);
      setForm(emptyForm());
      setMedSlots(2);
      showToast('Rezept gedruckt');
    } catch {
      showToast('Drucken fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleSendToChat() {
    if (!hasAnyMed()) { showToast('Bitte mindestens ein Medikament eingeben.', 'error'); return; }
    setBusy(true);
    try {
      const arzt = await getRezeptDoctorInfo(doctorId);
      const doc = buildRezeptPdf({
        patient: { name: patient.fullName || patient.name, svnr: patient.svnr, dob: dobFmt },
        arzt, medikamente: fieldsForPdf(), notes: form.notes, befreit: form.befreit,
      });
      const base64Data = doc.output('datauristring').split(',')[1];
      const medSummary = [form.med1.med, form.med2.med, form.med3.med, form.med4.med].filter(Boolean).join(', ') || 'Rezept';
      const filename = `Rezept_${(patient.fullName || patient.name || 'Patient').replace(/\s+/g, '_')}_${new Date().toLocaleDateString('de-AT').replace(/\./g, '-')}.pdf`;
      const sizeBytes = Math.round(base64Data.length * 0.75);
      const savedDoc = await uploadPatientDocument(patient.id, {
        category: 'rezept', title: medSummary, filename, mimeType: 'application/pdf', sizeBytes, base64Data,
      }, doctorId);
      await createPatientRezept(patient.id, rawFields(), doctorId, savedDoc.id);
      await sendDocumentMessageToPatient(patient.id, {
        text: `Rezept ausgestellt · ${medSummary}`, filename, docId: savedDoc.id, docSub: 'Kassenrezept',
        msgKey: 'chat.uw.rezept', msgParams: { summary: medSummary },
      });
      setForm(emptyForm());
      setMedSlots(2);
      showToast('Rezept per Chat gesendet');
    } catch {
      showToast('Senden über Chat fehlgeschlagen', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="k-rezept">
      <div className="anamnese-toggle-bar" style={{ cursor: 'default' }}>
        <div>
          <div className="anamnese-toggle-title">Rezept ausstellen</div>
          <div className="anamnese-toggle-sub">Österreichisches Kassenrezept</div>
        </div>
      </div>

      <div className="k-section">
        <div className="k-form-label">Patient</div>
        <div className="k-rezept-patient">{patient.fullName || patient.name || '— Patient wählen —'}</div>
      </div>

      <MedikamentBlock label="Medikament 1" value={form.med1} onChange={(v) => updateMed('med1', v)} />
      <MedikamentBlock label="Medikament 2 (optional)" value={form.med2} onChange={(v) => updateMed('med2', v)} muted />
      {medSlots >= 3 && <MedikamentBlock label="Medikament 3 (optional)" value={form.med3} onChange={(v) => updateMed('med3', v)} muted />}
      {medSlots >= 4 && <MedikamentBlock label="Medikament 4 (optional)" value={form.med4} onChange={(v) => updateMed('med4', v)} muted />}
      {medSlots < 4 && (
        <button type="button" className="k-rezept-add-med" onClick={() => setMedSlots((n) => n + 1)}>
          + Medikament hinzufügen
        </button>
      )}

      {alerts.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          {alerts.map((a, i) => (
            <div key={i} className={`k-rezept-alert ${a.type === 'allergy' ? 'k-rezept-alert-allergy' : 'k-rezept-alert-interaction'}`}>
              <div className="k-rezept-alert-label">{a.type === 'allergy' ? '⚠ Mögliche Allergie' : '⚠ Mögliche Wechselwirkung'}</div>
              {a.text}
            </div>
          ))}
          <div className="k-rezept-alert-note">Automatischer Hinweis auf Basis einer begrenzten, nicht vollständigen Liste bekannter Wechselwirkungen — ersetzt nicht die fachliche Beurteilung.</div>
        </div>
      )}

      {patient.cave && <div className="k-rezept-cave">⚠ CAVE: {patient.cave}</div>}

      <div className="k-form-section">
        <div className="k-form-label">Anmerkungen / Hinweise</div>
        <textarea className="k-form-input" rows={2} placeholder="z.B. Nach dem Essen einnehmen..." value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} style={{ resize: 'none' }} />
      </div>

      <label className="k-rezept-befreit">
        <input type="checkbox" checked={form.befreit} onChange={(e) => setForm((f) => ({ ...f, befreit: e.target.checked }))} />
        Rezeptgebührenbefreit
      </label>

      <div className="k-rezept-actions">
        <button type="button" className="btn-secondary" disabled={busy} onClick={handlePrint}>Drucken</button>
        <button type="button" className="btn-primary" disabled={busy} onClick={handleSendToChat}>Per Chat senden</button>
      </div>
      <div className="k-dsgvo-note">DSGVO-konform · Österreichisches Kassenrezept</div>
    </div>
  );
}
