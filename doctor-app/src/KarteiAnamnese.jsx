import { useEffect, useMemo, useState } from 'react';
import { ANAMNESE_COMMON_SECTIONS, ANAMNESE_GFB_QUESTIONS, anamneseSpecialtyInfo } from './lib/anamneseSchema';
import { getPatientAnamnese } from './lib/anamneseData';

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

// Phase 8 of the doctor.html -> React port: Kartei's Anamnese tab, read-
// only. Collapses to a summary bar by default (Fach label + GFB
// "Auffälligkeiten" highlights line), same reasoning as doctor.html's own
// merged Anamnese/Neu tab -- background history is rarely touched after
// the first fill-in, so it shouldn't demand scrolling past on every open.
// Doctor-side editing/re-saving (vendor/kartei-anamnese.js's saveAnamnese())
// is deliberately deferred to a later phase; this only displays what the
// patient already submitted.
export default function KarteiAnamnese({ patient }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setLoading(true);
    setExpanded(false);
    getPatientAnamnese(patient.id).then((d) => {
      setData(d);
      setLoading(false);
    });
  }, [patient.id]);

  const specialty = useMemo(() => anamneseSpecialtyInfo(patient.fach), [patient.fach]);
  const hasGfb = specialty.sections.some((s) => s.gfb);
  const flags = useMemo(() => collectGfbFlags(data), [data]);

  if (loading) return <div className="k-empty-state">Lädt...</div>;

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

      {expanded && (
        !data
          ? <div className="k-empty-state"><div className="k-empty-icon">📋</div>Noch keine Anamnese vom Patienten ausgefüllt</div>
          : (
            <div style={{ marginTop: 10 }}>
              {ANAMNESE_COMMON_SECTIONS.map((s) => <SectionRows section={s} data={data} key={s.title} />)}
              {specialty.sections.filter((s) => !s.gfb).map((s) => <SectionRows section={s} data={data} key={s.title} />)}
              {hasGfb && <GfbSection data={data} />}
            </div>
          )
      )}
    </div>
  );
}
