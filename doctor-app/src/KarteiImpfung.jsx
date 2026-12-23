import { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { VACCINE_NAMES, VACCINE_DOSE_LABELS, getImpfungenForPatient, addImpfungEntry } from './lib/impfungenData';
import { dueVaccinationsForPatient } from './lib/vaccineSchedule';
import { getDismissedVaccines, dismissVaccineForPatient } from './lib/vaccineDismissals';
import { loadImpfPreise, setVaccinePrice } from './lib/impfPreise';
import { openPdfAndPrint } from './lib/rezeptData';
import { showToast } from './lib/toast';

const SONSTIGE = 'Sonstige';
const todayIso = () => new Date().toISOString().split('T')[0];

function emptyForm() {
  return { name: VACCINE_NAMES[0].name, customName: '', datum: todayIso(), dosis: VACCINE_DOSE_LABELS[0], next: '', charge: '' };
}

function ImpfEintrag({ imp }) {
  const df = imp.datum ? new Date(imp.datum).toLocaleDateString('de-AT') : '—';
  const nextStr = imp.nextDue ? new Date(imp.nextDue).toLocaleDateString('de-AT') : '—';
  const isExpired = imp.nextDue && new Date(imp.nextDue) < new Date();
  return (
    <div className="k-impf-eintrag">
      <div className="k-impf-eintrag-main">
        <div className="k-impf-eintrag-title">{imp.vaccineName}{imp.doseLabel ? ' — ' + imp.doseLabel : ''}</div>
        <div className="k-impf-eintrag-sub">{df}{imp.charge ? ' · Charge: ' + imp.charge : ''}{imp.nextDue ? ' · Nächste: ' + nextStr : ''}</div>
      </div>
      {imp.nextDue && (
        <span className={`k-impf-badge ${isExpired ? 'k-impf-badge-due' : 'k-impf-badge-ok'}`}>{isExpired ? 'Fällig' : '✓ Aktuell'}</span>
      )}
    </div>
  );
}

// Phase 10 of the doctor.html -> React port: Kartei's "Impfung" tab
// (Impfpass), ported from vendor/kartei-impfung.js + the VACCINE_SCHEDULE/
// dueVaccinationsForPatient() subsystem already ported once for
// secretary-app (lib/vaccineSchedule.js, lib/impfungenData.js -- reused
// here verbatim). Shows the patient's real vaccination history, a due-
// vaccines warning banner, an inline "Neue Impfung eintragen" form, and a
// Drucken action that builds the same plain Impfpass PDF doctor.html
// prints. Phase 26 adds the due-list's own per-vaccine "Preis" field
// (vendor's setVaccinePrice()/loadImpfPreise() -- a per-device localStorage
// list, no behavior change) and its "nicht mehr anzeigen" × dismiss button
// (vendor's dismissVaccineDue(), supabase/phase57_vaccine_dismissals.sql).
export default function KarteiImpfung({ patient, doctorId }) {
  const [impfungen, setImpfungen] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [dismissed, setDismissed] = useState(new Set());
  const [preise, setPreise] = useState(() => loadImpfPreise());

  useEffect(() => {
    setLoading(true);
    setForm(emptyForm());
    let cancelled = false;
    Promise.all([getImpfungenForPatient(patient.id), getDismissedVaccines(patient.id)]).then(([data, dismissedSet]) => {
      if (cancelled) return;
      setImpfungen(data);
      setDismissed(dismissedSet);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [patient.id]);

  const due = useMemo(
    () => dueVaccinationsForPatient(patient.dob, impfungen).filter((d) => !dismissed.has(d.vaccine)),
    [patient.dob, impfungen, dismissed],
  );

  function handlePriceChange(vaccine, value) {
    setVaccinePrice(vaccine, value);
    setPreise((p) => ({ ...p, [vaccine]: value.trim() }));
  }

  async function handleDismiss(vaccine) {
    try {
      await dismissVaccineForPatient(patient.id, vaccine, doctorId);
      setDismissed((d) => new Set(d).add(vaccine));
    } catch {
      showToast('✗ Ausblenden fehlgeschlagen', 'error');
    }
  }

  async function handleSave() {
    let vaccineName = form.name;
    if (form.name === SONSTIGE) {
      vaccineName = form.customName.trim();
      if (!vaccineName) { showToast('Bitte Impfstoffname eingeben', 'error'); return; }
    }
    if (!form.datum) { showToast('Bitte Datum eingeben', 'error'); return; }
    const vaccine = VACCINE_NAMES.find((v) => v.name === vaccineName);
    setSaving(true);
    try {
      await addImpfungEntry(patient.id, {
        vaccineKey: vaccine ? vaccine.key : null, vaccineName, doseLabel: form.dosis,
        datum: form.datum, nextDue: form.next || null, charge: form.charge || null,
      }, doctorId);
      const data = await getImpfungenForPatient(patient.id);
      setImpfungen(data);
      setForm(emptyForm());
      showToast('✓ Impfung eingetragen');
    } catch {
      showToast('✗ Speichern fehlgeschlagen', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handlePrint() {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(16); doc.setFont('helvetica', 'bold'); doc.setTextColor(22, 163, 74);
    doc.text('Impfpass', 15, 14);
    doc.setDrawColor(22, 163, 74); doc.setLineWidth(0.6); doc.line(10, 19, 200, 19);
    doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.setTextColor(0, 0, 0);
    doc.text('Patient: ' + (patient.fullName || patient.name || '—'), 15, 27);
    doc.text('Datum: ' + new Date().toLocaleDateString('de-AT'), 150, 27);
    let y = 37;
    impfungen.forEach((imp) => {
      const title = imp.vaccineName + (imp.doseLabel ? ' — ' + imp.doseLabel : '');
      const sub = (imp.datum ? new Date(imp.datum).toLocaleDateString('de-AT') : '—') + (imp.charge ? ' · Charge: ' + imp.charge : '') + (imp.nextDue ? ' · Nächste: ' + new Date(imp.nextDue).toLocaleDateString('de-AT') : '');
      doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(0, 0, 0);
      doc.text(title, 15, y);
      doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 100, 100);
      doc.text(sub, 15, y + 5);
      doc.setLineWidth(0.3); doc.line(10, y + 8, 200, y + 8);
      y += 14;
      if (y > 270) { doc.addPage(); y = 20; }
    });
    doc.setFontSize(8); doc.setTextColor(150, 150, 150);
    doc.text('DSGVO-konform', 10, 285);
    openPdfAndPrint(doc.output('bloburl'));
  }

  return (
    <div className="k-impfung">
      <div className="anamnese-toggle-bar" style={{ cursor: 'default' }}>
        <div>
          <div className="anamnese-toggle-title">Impfpass</div>
          <div className="anamnese-toggle-sub">Österreichischer Impfkalender</div>
        </div>
      </div>

      {due.length > 0 && (
        <div className="k-impf-warnung">
          <div className="k-impf-warnung-title">⚠ Fällige Impfungen</div>
          {due.map((d, i) => (
            <div key={i} className="k-impf-warnung-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>{d.vaccine} — {d.detail}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <input
                  type="text"
                  value={preise[d.vaccine] || ''}
                  placeholder="Preis"
                  onChange={(e) => handlePriceChange(d.vaccine, e.target.value)}
                  style={{ width: 80, padding: '4px 6px', border: '1.5px solid #fecaca', borderRadius: 6, fontSize: 11, textAlign: 'right', background: 'white' }}
                />
                <button
                  type="button"
                  title="Nicht mehr anzeigen"
                  onClick={() => handleDismiss(d.vaccine)}
                  style={{ width: 22, height: 22, border: 'none', background: 'transparent', color: '#991b1b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 6, flexShrink: 0 }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="k-section" style={{ padding: '12px 14px' }}>
        {loading ? (
          <div className="k-impf-empty">Lädt...</div>
        ) : impfungen.length ? (
          impfungen.map((imp, i) => <ImpfEintrag key={i} imp={imp} />)
        ) : (
          <div className="k-impf-empty">Keine Impfungen erfasst</div>
        )}
      </div>

      <div className="k-form-card">
        <div className="k-form-card-title">＋ Neue Impfung eintragen</div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Impfstoff</div>
            <select className="k-form-input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}>
              {VACCINE_NAMES.map((v) => <option key={v.key} value={v.name}>{v.name}</option>)}
              <option value={SONSTIGE}>{SONSTIGE}</option>
            </select>
            {form.name === SONSTIGE && (
              <input className="k-form-input" placeholder="Impfstoffname eingeben..." style={{ marginTop: 6 }} value={form.customName} onChange={(e) => setForm((f) => ({ ...f, customName: e.target.value }))} />
            )}
          </div>
          <div className="k-form-section">
            <div className="k-form-label">Datum</div>
            <input className="k-form-input" type="date" value={form.datum} onChange={(e) => setForm((f) => ({ ...f, datum: e.target.value }))} />
          </div>
        </div>
        <div className="k-form-row">
          <div className="k-form-section">
            <div className="k-form-label">Dosis</div>
            <select className="k-form-input" value={form.dosis} onChange={(e) => setForm((f) => ({ ...f, dosis: e.target.value }))}>
              {VACCINE_DOSE_LABELS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <div className="k-form-section">
            <div className="k-form-label">Nächste Auffrischung</div>
            <input className="k-form-input" type="date" value={form.next} onChange={(e) => setForm((f) => ({ ...f, next: e.target.value }))} />
          </div>
        </div>
        <div className="k-form-section">
          <div className="k-form-label">Chargennummer (optional)</div>
          <input className="k-form-input" placeholder="z.B. A12345B" value={form.charge} onChange={(e) => setForm((f) => ({ ...f, charge: e.target.value }))} />
        </div>
        <button type="button" className="k-form-save" disabled={saving} onClick={handleSave}>{saving ? 'Speichert...' : '✓ Impfung speichern'}</button>
      </div>

      <div className="k-rezept-actions">
        <button type="button" className="btn-secondary" disabled={!impfungen.length} onClick={handlePrint}>Drucken</button>
      </div>
      <div className="k-dsgvo-note">DSGVO-konform</div>
    </div>
  );
}
