import { useEffect, useMemo, useState } from 'react';
import { getVisitsForPatient, createPatientVisit } from './lib/visitsData';
import { detectFollowupReminder } from './lib/followupReminders';
import { searchIcd10 } from './lib/icd10';
import { showToast } from './lib/toast';

const TYPE_STYLE = {
  Notfall: { background: '#fef2f2', color: '#dc2626' },
  Erstgespräch: { background: '#f0fdf4', color: '#16a34a' },
  Telefonisch: { background: '#f0f9ff', color: '#0284c7' },
  Kontrolle: { background: '#fef9c3', color: '#854d0e' },
  Ordination: { background: '#f1f5f9', color: '#475569' },
};

function fmtDate(d) {
  return new Date(d).toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const EMPTY_FORM = { date: new Date().toISOString().split('T')[0], type: 'Ordination', beschwerde: '', temp: '', bd: '', schmerz: '', diag: '', notes: '', therapy: '' };

export default function KarteiVerlauf({ patient, doctorName }) {
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState('all');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);
  const [icdResults, setIcdResults] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    getVisitsForPatient(patient.id).then((rows) => {
      setVisits(rows);
      setLoading(false);
    });
  }, [patient.id]);

  const years = useMemo(() => [...new Set(visits.map((v) => v.visit_date.slice(0, 4)))].sort((a, b) => b - a), [visits]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return visits.filter((v) => {
      const ym = year === 'all' || v.visit_date.startsWith(year);
      const tm = !q || [v.diagnose, v.notes, v.visit_type, v.therapy || ''].some((s) => (s || '').toLowerCase().includes(q));
      return ym && tm;
    });
  }, [visits, year, query]);

  const reminder = useMemo(() => detectFollowupReminder(visits.map((v) => ({ date: v.visit_date, diag: v.diagnose }))), [visits]);

  function onDiagInput(value) {
    setForm((f) => ({ ...f, diag: value }));
    setIcdResults(value.trim() ? searchIcd10(value, 20) : []);
  }

  function pickIcd(code, label) {
    setForm((f) => ({ ...f, diag: `${code} – ${label}` }));
    setIcdResults([]);
  }

  async function saveVisit() {
    if (!form.date) { showToast('Bitte ein Datum angeben.', 'error'); return; }
    setSaving(true);
    try {
      const row = await createPatientVisit(patient.id, { ...form, diag: form.diag.trim() || 'Keine Diagnose', notes: form.notes.trim() || '–' }, doctorName || null);
      setVisits((vs) => [row, ...vs]);
      setForm(EMPTY_FORM);
      setIcdResults([]);
      showToast('Besuch gespeichert', 'success');
    } catch {
      showToast('Speichern fehlgeschlagen', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {!loading && reminder && (
        <div id="kFollowupWarnung">
          <div style={{ fontSize: 11, fontWeight: 700, color: '#854d0e', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>⏰ Kontroll-Erinnerung</div>
          <div style={{ fontSize: 12, color: '#713f12' }}>{reminder.label}: letzter Besuch vor {reminder.monthsSince} Monaten (empfohlenes Intervall: alle {reminder.thresholdMonths} Monate). Evtl. Kontrolltermin vereinbaren.</div>
        </div>
      )}

      <div className="k-filter-bar">
        <div className="k-search-wrap">
          <span className="k-search-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg></span>
          <input type="text" className="k-search-input" placeholder="Diagnose suchen..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="k-year-pills">
          <button type="button" className={`k-year-pill${year === 'all' ? ' active' : ''}`} onClick={() => setYear('all')}>Alle</button>
          {years.map((y) => (
            <button key={y} type="button" className={`k-year-pill${year === y ? ' active' : ''}`} onClick={() => setYear(y)}>{y}</button>
          ))}
        </div>
        <div className="k-visit-count">{filtered.length} Einträge{year !== 'all' ? ` · ${year}` : ''}</div>
      </div>

      <div>
        {loading && <div className="k-empty-state">Lädt...</div>}
        {!loading && !filtered.length && (
          <div className="k-empty-state"><div className="k-empty-icon">📋</div>Keine Einträge gefunden</div>
        )}
        {!loading && filtered.map((v) => {
          const ts = TYPE_STYLE[v.visit_type] || TYPE_STYLE.Ordination;
          const vitals = [
            v.beschwerde ? `Beschwerde: ${v.beschwerde}` : '',
            v.temperature ? `Temp. ${v.temperature}` : '',
            v.blutdruck ? `RR ${v.blutdruck}` : '',
            v.schmerz ? `Schmerz ${v.schmerz}/10` : '',
          ].filter(Boolean).join(' · ');
          return (
            <div className="k-visit" key={v.id}>
              <div className="k-visit-header">
                <span className="k-visit-date">{fmtDate(v.visit_date)}</span>
                <span className="k-visit-type" style={ts}>{v.visit_type}</span>
              </div>
              <div className="k-visit-diag">{v.diagnose || 'Keine Diagnose'}</div>
              {vitals && <div className="k-visit-notes" style={{ color: '#0891b2', fontWeight: 600 }}>{vitals}</div>}
              <div className="k-visit-notes">{v.notes || '–'}</div>
              {v.therapy && <span className="k-visit-therapy">{v.therapy}</span>}
            </div>
          );
        })}
      </div>

      <div className="k-section" style={{ marginTop: 10 }}>
        <div className="k-section-title">Neue Behandlung</div>
        <div className="k-form" style={{ padding: 0 }}>
          <div className="k-form-row">
            <div className="k-form-group">
              <label className="k-form-label">Datum</label>
              <input type="date" className="k-form-input" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
            </div>
            <div className="k-form-group">
              <label className="k-form-label">Typ</label>
              <select className="k-form-input" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
                <option>Ordination</option>
                <option>Kontrolle</option>
                <option>Erstgespräch</option>
                <option>Telefonisch</option>
                <option>Notfall</option>
              </select>
            </div>
          </div>

          <div className="k-form-group">
            <label className="k-form-label">Hauptbeschwerde</label>
            <textarea className="k-form-input" rows={2} placeholder="z.B. Husten seit 3 Tagen, Fieber 38.5°C..." style={{ resize: 'none' }} value={form.beschwerde} onChange={(e) => setForm((f) => ({ ...f, beschwerde: e.target.value }))} />
          </div>
          <div className="k-form-row-3">
            <div className="k-form-group">
              <label className="k-form-label">Temperatur</label>
              <input type="text" className="k-form-input" placeholder="z.B. 38.5°C" value={form.temp} onChange={(e) => setForm((f) => ({ ...f, temp: e.target.value }))} />
            </div>
            <div className="k-form-group">
              <label className="k-form-label">Blutdruck</label>
              <input type="text" className="k-form-input" placeholder="z.B. 120/80" value={form.bd} onChange={(e) => setForm((f) => ({ ...f, bd: e.target.value }))} />
            </div>
            <div className="k-form-group">
              <label className="k-form-label">Schmerzstärke</label>
              <select className="k-form-input" value={form.schmerz} onChange={(e) => setForm((f) => ({ ...f, schmerz: e.target.value }))}>
                <option value="">— nicht erfasst —</option>
                {Array.from({ length: 11 }, (_, i) => i).map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </div>

          <div className="k-form-group" style={{ position: 'relative' }}>
            <label className="k-form-label">Diagnose / ICD</label>
            <input type="text" className="k-form-input" autoComplete="off" placeholder="z.B. J06.9 – Akute Infektion" value={form.diag}
              onChange={(e) => onDiagInput(e.target.value)}
              onFocus={() => onDiagInput(form.diag)}
              onBlur={() => setTimeout(() => setIcdResults([]), 150)}
            />
            {icdResults.length > 0 && (
              <div className="k-icd-results">
                {icdResults.map(([code, label]) => (
                  <div className="k-icd-result" key={code} onMouseDown={() => pickIcd(code, label)}><b>{code}</b> – {label}</div>
                ))}
              </div>
            )}
          </div>
          <div className="k-form-group">
            <label className="k-form-label">Befund &amp; Notizen</label>
            <textarea className="k-form-input" rows={3} placeholder="Klinische Beobachtungen..." style={{ resize: 'none' }} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </div>
          <div className="k-form-group">
            <label className="k-form-label">Therapie / Medikamente</label>
            <input type="text" className="k-form-input" placeholder="z.B. Amoxicillin 500mg 3×tägl." value={form.therapy} onChange={(e) => setForm((f) => ({ ...f, therapy: e.target.value }))} />
          </div>
          <button type="button" className="k-form-save" disabled={saving} onClick={saveVisit}>{saving ? 'Speichert...' : 'Besuch speichern'}</button>
        </div>
      </div>
    </>
  );
}
