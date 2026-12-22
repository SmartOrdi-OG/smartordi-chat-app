import { useEffect, useState } from 'react';
import { fetchPracticeSettings, updatePracticeField } from './lib/staffAuth';
import { showToast } from './lib/toast';

function PraxisField({ label, value, onCommit, readOnly }) {
  const [draft, setDraft] = useState(value || '');
  useEffect(() => { setDraft(value || ''); }, [value]);
  return (
    <div>
      <label className="form-label">{label}</label>
      <input
        className="form-input"
        value={draft}
        readOnly={readOnly}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (!readOnly && draft !== (value || '')) onCommit(draft); }}
        style={readOnly ? { background: '#f8fafc', color: 'var(--text-2)' } : undefined}
      />
    </div>
  );
}

// Phase 6 of the doctor.html -> React port: the first real slice of
// #view-settings -- just its Praxisprofil card (Name der Praxis/Adresse/
// Telefon, editable; Name des Arztes/Fachrichtung, read-only from the
// doctor's own profile -- doctor.html's own "Name des Arztes" input has no
// onchange/save handler either, and "Fachrichtung" there only ever writes
// to localStorage, never a real column, so neither is actually editable
// in doctor.html itself). Praxis-Chat toggle, Labor-E-Mail, e-card/ELGA
// info, "Ihr Paket" and Team are deliberately deferred to later phases.
export default function EinstellungenView({ profile }) {
  const [practice, setPractice] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPracticeSettings().then((p) => {
      setPractice(p);
      setLoading(false);
    });
  }, []);

  async function saveField(field, value) {
    if (!practice) return;
    try {
      await updatePracticeField(practice.id, field, value);
      setPractice((p) => ({ ...p, [field]: value }));
      showToast('Gespeichert', 'success');
    } catch {
      showToast('Speichern fehlgeschlagen', 'error');
    }
  }

  return (
    <div className="dashboard" style={{ padding: 28 }}>
      <div className="dash-header" style={{ marginBottom: 24, background: 'none', padding: 0 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-1)' }}>Einstellungen</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>Praxisprofil</div>
        </div>
      </div>

      <div className="dash-card" style={{ marginBottom: 20, maxWidth: 640 }}>
        <div className="dash-card-header">Praxisprofil</div>
        <div className="dash-card-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          {loading && <div className="empty-placeholder">Lädt...</div>}
          {!loading && (
            <>
              <PraxisField label="Name der Praxis" value={practice && practice.name} onCommit={(v) => saveField('name', v)} />
              <PraxisField label="Name des Arztes/der Ärztin" value={profile.fullName} readOnly />
              <PraxisField label="Fachrichtung" value={profile.fach} readOnly />
              <PraxisField label="Adresse der Ordination" value={practice && practice.adresse} onCommit={(v) => saveField('adresse', v)} />
              <PraxisField label="Telefon" value={practice && practice.tel} onCommit={(v) => saveField('tel', v)} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
