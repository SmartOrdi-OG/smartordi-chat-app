import { useEffect, useState } from 'react';
import { searchPatientsByCriteria } from './lib/patientsData';
import { colorForName } from './lib/avatarColor';
import { showToast } from './lib/toast';

// Phase 16 of the doctor.html -> React port: the Kartei-internal "Suche"
// tab (#ktab-suche) -- a patient lookup by Name/SV-Nummer/Geburtsdatum,
// each independently optional, searching the whole practice roster rather
// than filtering the already-rendered sidebar list (searchPatientsByCriteria()
// in lib/patientsData.js, mirroring vendor/patient-data.js's own function of
// the same name). "Kartei öffnen" re-points this same, already-open Kartei
// overlay at the selected result (onOpenPatient, handled by KarteiPanel);
// "Termin buchen" is a toast only, matching doctor.html's own
// searchPatient() which never actually opens a booking flow from here either.
export default function KarteiSuche({ onOpenPatient }) {
  const [name, setName] = useState('');
  const [svnr, setSvnr] = useState('');
  const [dob, setDob] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!name.trim() && !svnr.trim() && !dob) {
      setResults(null);
      return;
    }
    setLoading(true);
    const handle = setTimeout(() => {
      searchPatientsByCriteria({ name, svnr, dob }).then((rows) => {
        setResults(rows);
        setLoading(false);
      });
    }, 300);
    return () => clearTimeout(handle);
  }, [name, svnr, dob]);

  return (
    <div style={{ padding: 16 }}>
      <div style={{ background: 'linear-gradient(135deg,#0E5E56,#12746A)', borderRadius: 14, padding: 16, marginBottom: 16, maxWidth: 640, marginLeft: 'auto', marginRight: 'auto' }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: 'white' }}>Patientensuche</div>
        <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.8)', marginTop: 2 }}>Nach Name, SV-Nummer oder Geburtsdatum</div>
      </div>

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: '0 3px 12px rgba(16,24,29,0.06)', padding: '16px 18px', margin: '0 auto 14px', maxWidth: 640 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
          <div>
            <div className="k-form-label">Name</div>
            <input className="k-form-input" placeholder="Vor- oder Nachname..." value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <div className="k-form-label">SV-Nummer</div>
            <input className="k-form-input" placeholder="XXXX TTMMJJ..." value={svnr} onChange={(e) => setSvnr(e.target.value)} />
          </div>
          <div>
            <div className="k-form-label">Geburtsdatum</div>
            <input className="k-form-input" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        {results === null && (
          <div style={{ textAlign: 'center', padding: 30, color: '#94a3b8', fontSize: 13 }}>Suchbegriff eingeben...</div>
        )}
        {results !== null && loading && (
          <div style={{ textAlign: 'center', padding: 30, color: '#94a3b8', fontSize: 13 }}>Suche läuft...</div>
        )}
        {results !== null && !loading && results.length === 0 && (
          <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8', fontSize: 13 }}>Kein Patient gefunden</div>
        )}
        {results !== null && !loading && results.map((p) => {
          const pname = p.fullName || p.name || '?';
          return (
            <div key={p.id} style={{ background: 'white', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <div style={{ width: 42, height: 42, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700, color: 'white', background: colorForName(pname) }}>{pname[0]}</div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{pname}</div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>{p.versicherung || '—'} · SV: {p.svnr || '—'}</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12, color: '#475569', marginBottom: 12 }}>
                <div>Geb: {p.dob ? new Date(p.dob).toLocaleDateString('de-AT') : '—'}</div>
                <div>{p.tel || '—'}</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => onOpenPatient(p)} style={{ flex: 1, padding: 8, background: '#EAF4F1', border: '1px solid #bfdbfe', borderRadius: 8, color: '#0E5E56', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Kartei öffnen</button>
                <button type="button" onClick={() => showToast(`Termin für ${pname} buchen`)} style={{ flex: 1, padding: 8, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, color: '#16a34a', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Termin buchen</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
