import { useEffect, useState } from 'react';
import { renderQrDataUrl } from './lib/qr';
import { createStaffInvite } from './lib/teamData';
import { showToast } from './lib/toast';

const FACH_OPTIONS = [
  'Allgemeinmedizin', 'Kinderheilkunde', 'Gynäkologie', 'Kardiologie', 'Neurologie',
  'Innere Medizin', 'Orthopädie', 'Dermatologie', 'Psychiatrie', 'HNO', 'Augenheilkunde', 'Urologie',
];

// Mirrors openStaffInviteModal()/updateStaffInviteLink() -- a one-time
// invite link (staff_invites row + QR), same shape as secretary-app's own
// patient invite (NewPatientModal/PatientCredentialsModal): the invited
// person scans/clicks it and picks their own username/password on /login,
// rather than this app ever handling account credentials directly.
export default function StaffInviteModal({ role, invitedById, onClose }) {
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

  useEffect(() => { generate(); }, [role, fach]);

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
          {role === 'arzt' && (
            <div style={{ marginBottom: 14 }}>
              <label className="form-label">Fachrichtung</label>
              <select className="form-input" value={fach} onChange={(e) => setFach(e.target.value)}>
                {FACH_OPTIONS.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </div>
          )}
          {link && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <img src={renderQrDataUrl(link)} alt="Einladungs-QR-Code" style={{ width: 180, height: 180, border: '2px solid #e2e8f0', borderRadius: 16 }} />
            </div>
          )}
          <label className="form-label">Einladungslink</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ flex: 1, background: '#f8fafc', border: '1.5px solid #e2e8f0', borderRadius: 8, padding: '9px 12px', fontSize: 13, color: '#0f172a', wordBreak: 'break-all' }}>
              {creating ? 'Wird erstellt…' : (link || 'Fehler beim Erstellen')}
            </div>
            <button className="btn-secondary" type="button" onClick={copyLink} disabled={!link}>Kopieren</button>
          </div>
          <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 10 }}>Diesen Link oder QR-Code an die eingeladene Person senden — sie wählt auf /login direkt ihren eigenen Benutzernamen und ihr eigenes Passwort.</div>
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" type="button" onClick={onClose}>Fertig</button>
        </div>
      </div>
    </div>
  );
}
