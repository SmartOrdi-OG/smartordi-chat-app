import { useEffect, useMemo, useState } from 'react';
import { ANAMNESE_COMMON_SECTIONS, ANAMNESE_GFB_QUESTIONS, anamneseSpecialtyInfo } from './lib/anamneseSchema';
import { getPatientAnamnese, savePatientAnamnese } from './lib/anamneseData';
import { showToast } from './lib/toast';

// Mirrors vendor/kartei-anamnese.js's collectGfbAuffaelligkeiten() -- every
// Gesundheitsfragebogen question answered "Ja", as "question — detail"
// (or just the question, if no detail was given).
function collectGfbFlags(data) {
  if (!data) return [];
  const out = [];
  ANAMNESE_GFB_QUESTIONS.forEach((q) => {
    if (data[q.key] !== 'Ja') return;
    const detail = (data[q.key + '.detail'] || '').trim();
    out.push(detail ? `${q.question} — ${detail}` : q.question);
  });
  return out;
}

function answeredFields(block) {
  if (block.kind === 'checkboxes') return block.items;
  if (block.kind === 'grid') return block.fields;
  if (block.kind === 'subheader') return [];
  return [block];
}

// Renders only the fields a patient actually answered -- same "scan what's
// filled in" spirit as Kartei Verlauf/doctor.html's own read-only views,
// rather than a blank form with every possible field shown.
function SectionRows({ section, data }) {
  const rows = [];
  (section.blocks || []).forEach((block) => {
    if (block.kind === 'checkboxes') {
      const checked = block.items.filter((item) => data[item.key]);
      checked.forEach((item) => rows.push({ key: item.key, label: item.label, value: 'Ja' }));
      return;
    }
    answeredFields(block).forEach((field) => {
      const raw = data[field.key];
      if (!raw || !String(raw).trim()) return;
      // Most unlabeled fields are the only field in their section, so the
      // section title alone already reads fine as the row's label -- only
      // a placeholder that isn't just an example value ("z.B. ...") is a
      // better, more specific fallback than that (e.g. "Weitere Allergien").
      const looksLikeLabel = field.placeholder && !/^z\.B\./i.test(field.placeholder);
      const fallbackLabel = looksLikeLabel ? field.placeholder.replace(/\.\.\.$/, '') : section.title;
      if (field.kind === 'select') {
        const opt = (field.options || []).find((o) => o.value === raw);
        rows.push({ key: field.key, label: field.label || fallbackLabel, value: opt ? opt.label : raw });
      } else {
        rows.push({ key: field.key, label: field.label || fallbackLabel, value: raw });
      }
    });
  });
  if (!rows.length) return null;
  return (
    <div className="k-section">
      <div className="k-section-title">{section.title}</div>
      {rows.map((r) => <div className="k-row" key={r.key}><span className="k-label">{r.label}</span><span className="k-value">{r.value}</span></div>)}
    </div>
  );
}

function fieldDefault(field) {
  if (field.kind === 'select') return field.options[0].value;
  return '';
}

function collectBlockDefaults(block, into) {
  if (block.kind === 'checkboxes') block.items.forEach((item) => { into[item.key] = false; });
  else if (block.kind === 'grid') block.fields.forEach((f) => { into[f.key] = fieldDefault(f); });
  else if (block.kind === 'subheader') { /* no field */ }
  else into[block.key] = fieldDefault(block);
}

// Mirrors patient-app's AnamneseScreen.jsx's buildInitialData() -- editing
// always shows every field the specialty schema defines (not just the ones
// already answered), same full-form experience vendor/kartei-anamnese.js's
// loadAnamneseForPatient() gives (it resets the whole form, then overlays
// whatever the patient already submitted).
function buildEditData(specialtySections, existing) {
  const data = {};
  ANAMNESE_COMMON_SECTIONS.forEach((s) => (s.blocks || []).forEach((b) => collectBlockDefaults(b, data)));
  specialtySections.forEach((section) => {
    if (section.gfb) {
      ANAMNESE_GFB_QUESTIONS.forEach((q) => {
        data[q.key] = 'Nein';
        data[q.key + '.detail'] = '';
      });
      return;
    }
    (section.blocks || []).forEach((b) => collectBlockDefaults(b, data));
  });
  return { ...data, ...(existing || {}) };
}

function EditField({ field, data, onChange }) {
  return (
    <div className="k-form-row">
      <label className="k-form-label">{field.label}</label>
      {field.kind === 'select' ? (
        <select className="k-form-input" value={data[field.key] ?? field.options[0].value} onChange={(e) => onChange(field.key, e.target.value)}>
          {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : (
        <input className="k-form-input" type={field.inputType || 'text'} placeholder={field.placeholder} value={data[field.key] ?? ''} onChange={(e) => onChange(field.key, e.target.value)} />
      )}
    </div>
  );
}

function EditBlock({ block, data, onChange }) {
  if (block.kind === 'checkboxes') {
    return (
      <div className="k-form-row">
        {block.label && <label className="k-form-label">{block.label}</label>}
        {block.items.map((item) => (
          <label className="k-mkp-check-row" key={item.key}>
            <input type="checkbox" checked={!!data[item.key]} onChange={(e) => onChange(item.key, e.target.checked)} /> {item.label}
          </label>
        ))}
      </div>
    );
  }
  if (block.kind === 'textarea') {
    return (
      <div className="k-form-row">
        {block.label && <label className="k-form-label">{block.label}</label>}
        <textarea className="k-form-input" rows={2} placeholder={block.placeholder} value={data[block.key] ?? ''} onChange={(e) => onChange(block.key, e.target.value)} />
      </div>
    );
  }
  if (block.kind === 'text') {
    return (
      <div className="k-form-row">
        {block.label && <label className="k-form-label">{block.label}</label>}
        <input className="k-form-input" type={block.inputType || 'text'} placeholder={block.placeholder} value={data[block.key] ?? ''} onChange={(e) => onChange(block.key, e.target.value)} />
      </div>
    );
  }
  if (block.kind === 'select') {
    return (
      <div className="k-form-row">
        {block.label && <label className="k-form-label">{block.label}</label>}
        <select className="k-form-input" value={data[block.key] ?? block.options[0].value} onChange={(e) => onChange(block.key, e.target.value)}>
          {block.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
    );
  }
  if (block.kind === 'grid') {
    return <div className="k-form-row-3">{block.fields.map((f) => <EditField key={f.key} field={f} data={data} onChange={onChange} />)}</div>;
  }
  if (block.kind === 'subheader') {
    return <div className="k-form-card-title">{block.label}</div>;
  }
  return null;
}

function EditGfbSection({ data, onChange }) {
  return (
    <div className="k-section">
      <div className="k-section-title">Gesundheitsfragebogen</div>
      {ANAMNESE_GFB_QUESTIONS.map((q) => (
        <div className="k-gfb-row" key={q.key}>
          <div className="k-gfb-row-top">
            <span className="k-gfb-question">{q.question}</span>
            <select className="k-form-input" style={{ width: 'auto' }} value={data[q.key] ?? 'Nein'} onChange={(e) => onChange(q.key, e.target.value)}>
              <option value="Nein">Nein</option>
              <option value="Ja">Ja</option>
            </select>
          </div>
          {q.followupPlaceholder && data[q.key] === 'Ja' && (
            <input className="k-form-input" style={{ marginTop: 6 }} placeholder={q.followupPlaceholder} value={data[q.key + '.detail'] ?? ''} onChange={(e) => onChange(q.key + '.detail', e.target.value)} />
          )}
        </div>
      ))}
    </div>
  );
}

function EditSection({ section, data, onChange }) {
  if (section.gfb) return <EditGfbSection data={data} onChange={onChange} />;
  return (
    <div className="k-section">
      <div className="k-section-title">{section.title}</div>
      {section.blocks.map((block, i) => <EditBlock key={block.key || i} block={block} data={data} onChange={onChange} />)}
    </div>
  );
}

function GfbSection({ data }) {
  const [onlyJa, setOnlyJa] = useState(false);
  const questions = onlyJa ? ANAMNESE_GFB_QUESTIONS.filter((q) => data[q.key] === 'Ja') : ANAMNESE_GFB_QUESTIONS;
  return (
    <div className="k-section">
      <div className="k-section-title">Gesundheitsfragebogen</div>
      <label className="k-gfb-filter">
        <input type="checkbox" checked={onlyJa} onChange={(e) => setOnlyJa(e.target.checked)} /> Nur Ja-Antworten anzeigen
      </label>
      {questions.map((q) => {
        const answer = data[q.key] || 'Nein';
        const detail = (data[q.key + '.detail'] || '').trim();
        return (
          <div className="k-gfb-row" key={q.key}>
            <div className="k-gfb-row-top">
              <span className="k-gfb-question">{q.question}</span>
              <span className={`k-gfb-pill${answer === 'Ja' ? ' ja' : ''}`}>{answer}</span>
            </div>
            {answer === 'Ja' && detail && <div className="k-gfb-detail">{detail}</div>}
          </div>
        );
      })}
    </div>
  );
}

// Phase 8 of the doctor.html -> React port: Kartei's Anamnese tab.
// Collapses to a summary bar by default (Fach label + GFB "Auffälligkeiten"
// highlights line), same reasoning as doctor.html's own merged Anamnese/Neu
// tab -- background history is rarely touched after the first fill-in, so
// it shouldn't demand scrolling past on every open. Phase 24 adds doctor-
// side editing/re-saving (vendor/kartei-anamnese.js's saveAnamnese()) --
// "Bearbeiten" swaps the read-only section rows for the same editable
// fields patient-app's own AnamneseScreen.jsx renders, so a doctor can fill
// in or correct a patient's history (including before the patient has ever
// submitted one themselves) from the same specialty-keyed schema.
export default function KarteiAnamnese({ patient }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editData, setEditData] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    setExpanded(false);
    setEditing(false);
    getPatientAnamnese(patient.id).then((d) => {
      setData(d);
      setLoading(false);
    });
  }, [patient.id]);

  const specialty = useMemo(() => anamneseSpecialtyInfo(patient.fach), [patient.fach]);
  const hasGfb = specialty.sections.some((s) => s.gfb);
  const flags = useMemo(() => collectGfbFlags(data), [data]);

  if (loading) return <div className="k-empty-state">Lädt...</div>;

  function startEditing() {
    setEditData(buildEditData(specialty.sections, data));
    setEditing(true);
  }

  function handleEditChange(key, value) {
    setEditData((d) => ({ ...d, [key]: value }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      await savePatientAnamnese(patient.id, editData);
      setData(editData);
      setEditing(false);
      showToast('✓ Anamnese gespeichert');
    } catch {
      showToast('Speichern fehlgeschlagen', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="anamnese-toggle-bar" onClick={() => setExpanded((v) => !v)}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="anamnese-toggle-title"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: '-2px' }}><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><rect x="9" y="3" width="6" height="4" rx="1" ry="1" /></svg> Anamnese</div>
          <div className="anamnese-toggle-sub">{specialty.label}</div>
          {data && hasGfb && (
            <div className="anamnese-toggle-highlights">
              {flags.length ? `⚠ ${flags.length} Auffällig${flags.length === 1 ? 'keit' : 'keiten'}: ${flags.join(', ')}` : 'Keine Auffälligkeiten im Gesundheitsfragebogen'}
            </div>
          )}
        </div>
        <span className="anamnese-toggle-arrow">{expanded ? '▴' : '▾'}</span>
      </div>

      {expanded && !editing && (
        <>
          <button type="button" className="k-mkp-back" style={{ margin: '10px 14px 0' }} onClick={startEditing}>✎ Bearbeiten</button>
          {!data
            ? <div className="k-empty-state"><div className="k-empty-icon">📋</div>Noch keine Anamnese vom Patienten ausgefüllt</div>
            : (
              <div style={{ marginTop: 10 }}>
                {ANAMNESE_COMMON_SECTIONS.map((s) => <SectionRows section={s} data={data} key={s.title} />)}
                {specialty.sections.filter((s) => !s.gfb).map((s) => <SectionRows section={s} data={data} key={s.title} />)}
                {hasGfb && <GfbSection data={data} />}
              </div>
            )}
        </>
      )}

      {expanded && editing && (
        <div style={{ marginTop: 10 }}>
          {ANAMNESE_COMMON_SECTIONS.map((s) => <EditSection section={s} data={editData} onChange={handleEditChange} key={s.title} />)}
          {specialty.sections.filter((s) => !s.gfb).map((s) => <EditSection section={s} data={editData} onChange={handleEditChange} key={s.title} />)}
          {hasGfb && <EditGfbSection data={editData} onChange={handleEditChange} />}
          <div style={{ display: 'flex', gap: 10, padding: '0 14px 14px' }}>
            <button type="button" className="k-form-save" disabled={saving} onClick={handleSave}>{saving ? 'Speichert...' : '✓ Anamnese speichern'}</button>
            <button type="button" className="k-mkp-back" disabled={saving} onClick={() => setEditing(false)}>Abbrechen</button>
          </div>
        </div>
      )}
    </div>
  );
}
