import { useEffect, useState } from 'react';
import { MKP_EXAMS, mkpAgeDays, mkpStatusFor } from './lib/mkpExams';
import { getMkpExamsForPatient, saveMkpExam } from './lib/mkpData';
import { showToast } from './lib/toast';
import MkpFieldIcon from './lib/mkpFieldIcon.jsx';

// Kartei "MKP" (Mutter-Kind-Pass) tab -- the doctor's own staff-only record
// of the 13 standard Austrian pediatric checkups, ported from
// vendor/kartei-mkp.js's own renderKarteiMkp()/mkpOpenExam()/
// mkpSaveCurrentExam(). Parents already carry the official physical
// booklet (the legally recognized document) -- this is the doctor's own
// searchable, backed-up copy with automatic due-date tracking, never shown
// to the patient (no RPC, no anon policy on mkp_untersuchungen at all).
function MkpField({ field, value, onChange }) {
  if (field.type === 'num') {
    return (
      <div className="k-form-row">
        <label className="k-form-label k-form-label-icon"><MkpFieldIcon label={field.label} />{field.label}</label>
        <input type="number" className="k-form-input" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
      </div>
    );
  }
  if (field.type === 'text') {
    return (
      <div className="k-form-row">
        <label className="k-form-label k-form-label-icon"><MkpFieldIcon label={field.label} />{field.label}</label>
        <input type="text" className="k-form-input" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      </div>
    );
  }
  if (field.type === 'textarea') {
    return (
      <div className="k-form-row">
        <label className="k-form-label k-form-label-icon"><MkpFieldIcon label={field.label} />{field.label}</label>
        <textarea className="k-form-input" rows={2} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      </div>
    );
  }
  if (field.type === 'yn') {
    return (
      <div className="k-mkp-toggle-row">
        <span className="k-mkp-toggle-label"><MkpFieldIcon label={field.label} />{field.label}</span>
        <span>
          <label><input type="radio" name={field.id} checked={value === 'ja'} onChange={() => onChange('ja')} /> Ja</label>
          <label style={{ marginLeft: 10 }}><input type="radio" name={field.id} checked={value === 'nein'} onChange={() => onChange('nein')} /> Nein</label>
        </span>
      </div>
    );
  }
  if (field.type === 'status') {
    return (
      <div className="k-mkp-toggle-row">
        <span className="k-mkp-toggle-label"><MkpFieldIcon label={field.label} />{field.label}</span>
        <span>
          <label><input type="radio" name={field.id} checked={value === 'unauffaellig'} onChange={() => onChange('unauffaellig')} /> Unauffällig</label>
          <label style={{ marginLeft: 10 }}><input type="radio" name={field.id} checked={value === 'auffaellig'} onChange={() => onChange('auffaellig')} /> Auffällig</label>
        </span>
      </div>
    );
  }
  if (field.type === 'check') {
    return (
      <label className="k-mkp-check-row">
        <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} /> <MkpFieldIcon label={field.label} />{field.label}
      </label>
    );
  }
  return null;
}

export default function KarteiMkp({ patient, doctorId }) {
  const [records, setRecords] = useState(null);
  const [openExamKey, setOpenExamKey] = useState(null);
  const [formData, setFormData] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setRecords(null);
    setOpenExamKey(null);
    getMkpExamsForPatient(patient.id).then(setRecords);
  }, [patient.id]);

  const ageDays = mkpAgeDays(patient.dob);

  function openExam(examKey) {
    const record = (records || []).find((r) => r.examKey === examKey);
    setFormData((record && record.data) || {});
    setOpenExamKey(examKey);
  }

  async function handleSave() {
    setSaving(true);
    try {
      await saveMkpExam(patient.id, openExamKey, formData, doctorId);
      showToast('✓ Untersuchung gespeichert');
      const recs = await getMkpExamsForPatient(patient.id);
      setRecords(recs);
      setOpenExamKey(null);
    } catch {
      showToast('Speichern fehlgeschlagen', 'error');
    } finally {
      setSaving(false);
    }
  }

  if (records === null) return <div className="k-impfung"><div className="k-impf-empty">Lädt...</div></div>;

  if (openExamKey) {
    const exam = MKP_EXAMS.find((e) => e.key === openExamKey);
    return (
      <div className="k-impfung">
        <button type="button" className="k-mkp-back" onClick={() => setOpenExamKey(null)}>← Zurück zur Übersicht</button>
        <div className="k-form-card">
          <div className="k-form-card-title">{exam.title} — {exam.ageLabel}</div>
          {exam.fields.map((f) => (
            <MkpField key={f.id} field={f} value={formData[f.id]} onChange={(v) => setFormData((d) => ({ ...d, [f.id]: v }))} />
          ))}
          <button className="k-form-save" type="button" disabled={saving} onClick={handleSave}>
            {saving ? 'Speichert...' : 'Speichern'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="k-impfung">
      {MKP_EXAMS.map((exam) => {
        const record = records.find((r) => r.examKey === exam.key);
        const status = mkpStatusFor(exam, record, ageDays);
        return (
          <div key={exam.key} className="k-mkp-row" onClick={() => openExam(exam.key)}>
            <div className="k-impf-eintrag-main">
              <div className="k-impf-eintrag-title">{exam.title}</div>
              <div className="k-impf-eintrag-sub">{exam.ageLabel}</div>
            </div>
            <span className={`k-mkp-status k-mkp-status-${status.cls}`}>{status.label}</span>
          </div>
        );
      })}
    </div>
  );
}
