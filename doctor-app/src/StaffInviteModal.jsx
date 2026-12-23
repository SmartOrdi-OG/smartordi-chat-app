import { useEffect, useState } from 'react';
import { renderQrDataUrl } from './lib/qr';
import { createStaffInvite, createStaffDirectly } from './lib/teamData';
import { showToast } from './lib/toast';

const FACH_OPTIONS = [
  'Allgemeinmedizin', 'Kinderheilkunde', 'Gynäkologie', 'Kardiologie', 'Neurologie',
  'Innere Medizin', 'Orthopädie', 'Dermatologie', 'Psychiatrie', 'HNO', 'Augenheilkunde', 'Urologie',
];

const FIELD_STYLE = { flex: 1, background: '#f8fafc', border: '1.5px solid #e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, color: '#0f172a', wordBreak: 'break-all' };

// Real request from the practice owner (2026-12-23): the invite-link flow
// below assumes the new colleague has their own device to open the link
// on. His own medical-lab job does it the other way round -- IT tells you
// your Kürzel and hands you a ready-made temporary password, you log in
// with that, and the app then forces you to pick your own permanent
// password (see login.html's doLogin()/submitRecoveryPassword() for the
// must_change_password check this creates). Both paths stay available
// side by side; this toggle just picks which one runs.
export default function StaffInviteModal({ role, invitedById, onClose }) {
  const [mode, setMode] = useState('link');
  const [fach, setFach] = useState(FACH_OPTIONS[0]);
  const [link, setLink] = useState(null);
  const [creating, setCreating] = useState(false);

  async function generate() {
    setCreating(true);
    setLink(null);
    try {
      const token = await createStaffInvite(role, role === 'arzt' ? fach : null, invitedById);
      setLink(`${window.location.origin}/login?invite=${token}`);
    } catch {
      showToast('Einladung konnte nicht erstellt werden', 'error');
    } finally {
      setCreating(false);
    }
  }

  useEffect(() => { if (mode === 'link') generate(); }, [mode, role, fach]);

  function copyLink() {
    if (!link) return;
    navigator.clipboard.writeText(link).then(() => showToast('Link kopiert')).catch(() => showToast('Kopieren fehlgeschlagen', 'error'));
  }

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <div className="modal-title">{role === 'arzt' ? '+ Arzt/Ärztin einladen' : '+ Sekretär/in einladen'}</div>
          <button className="modal-close" type="button" onClick={onClose}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', gap: 6, marginBottom: 16, background: '#f1f5f9', borderRadius: 8, padding: 3 }}>
            {[['link', 'Über Link'], ['direct', 'Direkt anlegen']].map(([m, label]) => (
              <button
                key={m} type="button" onClick={() => setMode(m)}
                style={{
                  flex: 1, border: 'none', borderRadius: 6, padding: '7px 0', fontSize: 13, fontWeight: 700, cursor: 'pointer',
                  background: mode === m ? '#fff' : 'transparent',
                  color: mode === m ? '#0f172a' : '#64748b',
                  boxShadow: mode === m ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
                }}
              >{label}</button>
            ))}
          </div>

          {role === 'arzt' && (
            <div style={{ marginBottom: 14 }}>
              <label className="form-label">Fachrichtung</label>
              <select className="form-input" value={fach} onChange={(e) => setFach(e.target.value)}>
                {FACH_OPTIONS.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
          )}

          {mode === 'link' ? (
            <>
              {link && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                  <img src={renderQrDataUrl(link)} alt="Einladungs-QR-Code" style={{ width: 180, height: 180, border: '2px solid #e2e8f0', borderRadius: 16 }} />
                </div>
              )}
              <label className="form-label">Einladungslink</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <div style={FIELD_STYLE}>{creating ? 'Wird erstellt…' : (link || 'Fehler beim Erstellen')}</div>
                <button className="btn-secondary" type="button" onClick={copyLink} disabled={!link}>Kopieren</button>
              </div>
              <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 10 }}>Diesen Link oder QR-Code an die eingeladene Person senden — sie wählt auf /login direkt ihren eigenen Benutzernamen und ihr eigenes Passwort.</div>
            </>
          ) : (
            <DirectCreateForm role={role} fach={fach} />
          )}
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" type="button" onClick={onClose}>Fertig</button>
        </div>
      </div>
    </div>
  );
}

function DirectCreateForm({ role, fach }) {
  const [vorname, setVorname] = useState('');
  const [nachname, setNachname] = useState('');
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  async function submit() {
    if (!vorname.trim() || !nachname.trim()) {
      showToast('Bitte Vor- und Nachname eingeben', 'error');
      return;
    }
    setSaving(true);
    try {
      const r = await createStaffDirectly(vorname.trim(), nachname.trim(), role, fach, email.trim());
      setResult(r);
    } catch (err) {
      showToast(
        err.code === 'email_already_registered' ? 'Diese E-Mail-Adresse ist bereits registriert.' : 'Konto konnte nicht erstellt werden',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  function copy(value) {
    navigator.clipboard.writeText(value).then(() => showToast('Kopiert')).catch(() => showToast('Kopieren fehlgeschlagen', 'error'));
  }

  if (result) {
    return (
      <div>
        <div style={{ background: '#f0fdf4', border: '1.5px solid #bbf7d0', borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#166534', marginBottom: 10 }}>Konto erstellt — bitte jetzt notieren, wird nicht erneut angezeigt:</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <div style={FIELD_STYLE}><b>Kürzel:</b> {result.username}</div>
            <button className="btn-secondary" type="button" onClick={() => copy(result.username)}>Kopieren</button>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={FIELD_STYLE}><b>Vorläufiges Passwort:</b> {result.tempPassword}</div>
            <button className="btn-secondary" type="button" onClick={() => copy(result.tempPassword)}>Kopieren</button>
          </div>
        </div>
        <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 10 }}>Geben Sie dem/der Mitarbeiter/in Kürzel + vorläufiges Passwort weiter. Beim ersten Login wird automatisch ein eigenes Passwort verlangt.</div>
      </div>
    );
  }

  return (
    <div>
      <div className="form-group" style={{ marginBottom: 10 }}>
        <label className="form-label">Vorname</label>
        <input className="form-input" value={vorname} onChange={(e) => setVorname(e.target.value)} />
      </div>
      <div className="form-group" style={{ marginBottom: 10 }}>
        <label className="form-label">Nachname</label>
        <input className="form-input" value={nachname} onChange={(e) => setNachname(e.target.value)} />
      </div>
      <div className="form-group" style={{ marginBottom: 14 }}>
        <label className="form-label">E-Mail (optional)</label>
        <input className="form-input" type="email" placeholder="leer lassen, falls keine vorhanden" value={email} onChange={(e) => setEmail(e.target.value)} />
        <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>Ohne E-Mail funktioniert "Passwort vergessen" später nicht — ein Zurücksetzen läuft dann nur über Sie als Admin.</div>
      </div>
      <button className="btn-login" type="button" disabled={saving} onClick={submit}>{saving ? 'Wird erstellt…' : 'Konto erstellen'}</button>
    </div>
  );
}
