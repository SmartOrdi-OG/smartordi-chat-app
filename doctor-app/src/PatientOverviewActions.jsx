import { useEffect, useState } from 'react';
import { listColleagueDoctors } from './lib/staffAuth';
import { bulkReassignTermine } from './lib/termineData';
import { sendSystemMessageToPatient } from './lib/patientsData';
import { colorForName } from './lib/avatarColor';
import { showToast } from './lib/toast';

// Phase 18 of the doctor.html -> React port: the two quick-pickers that
// live in doctor.html's separate #patientOverviewPane (a chat-overview
// sidebar shown by default once a patient is selected, not part of the
// Kartei panel itself) -- "Patient weiterleiten" (internal reassignment of
// this patient's upcoming appointments to a colleague doctor at the same
// practice, confirmTransfer()) and "Patient überweisen" (a fast on-ramp
// into the Kartei's own Überweisung tab, pre-filled with a chosen
// Fachrichtung/name, startUeberweisenFromOverview()). doctor-app never
// ported the always-visible overview-pane-replaces-chat-by-default layout
// or the floating chat popup it goes with (Phase 3 already simplified
// patient selection to open the chat thread directly) -- so here both
// become modals opened from two new buttons next to "Kartei öffnen",
// instead of an always-visible sidebar panel.
function todayStr() { return new Date().toISOString().split('T')[0]; }

export function WeiterleitenModal({ patient, doctorId, onClose }) {
  const [colleagues, setColleagues] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listColleagueDoctors(doctorId).then((list) => {
      if (cancelled) return;
      setColleagues(list);
      setSelectedId(list[0] ? list[0].id : null);
    });
    return () => { cancelled = true; };
  }, [doctorId]);

  async function handleSubmit() {
    if (!selectedId) { showToast('Bitte einen Arzt/eine Ärztin auswählen', 'error'); return; }
    setSubmitting(true);
    try {
      const patientName = patient.fullName || patient.name || '';
      const { count, error } = await bulkReassignTermine(patientName, doctorId, selectedId, todayStr());
      if (error) {
        showToast('Weiterleiten fehlgeschlagen — bitte erneut versuchen', 'error');
        return;
      }
      const toDoctor = colleagues.find((c) => c.id === selectedId);
      const toDoctorName = toDoctor ? toDoctor.fullName : '';
      const trimmedNote = note.trim();
      const text = `↪ Sie wurden an ${toDoctorName} weitergeleitet.` + (trimmedNote ? ` Notiz: ${trimmedNote}` : '');
      let messaged = true;
      try {
        await sendSystemMessageToPatient(patient.id, text, 'chat.system.transferred', { doctorName: toDoctorName, note: trimmedNote || null });
      } catch {
        messaged = false;
      }
      const terminPart = count > 0 ? (count === 1 ? '1 Termin übertragen' : `${count} Termine übertragen`) : 'keine anstehenden Termine zum Übertragen gefunden';
      showToast(`Weitergeleitet an ${toDoctorName} · ${terminPart}` + (messaged ? ' · Patient per Chat informiert' : ''), 'success');
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">Patient weiterleiten</div>
          <button className="modal-close" type="button" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {colleagues === null && <div style={{ color: '#94a3b8', fontSize: 13 }}>Lädt…</div>}
          {colleagues !== null && colleagues.length === 0 && (
            <div style={{ background: '#fef9c3', border: '1px solid #fde68a', borderRadius: 10, padding: 12, fontSize: 12, color: '#854d0e' }}>
              Keine anderen Ärzt/innen in dieser Ordination registriert. Für eine Vertretung von außerhalb der Ordination nutzen Sie bitte die Kartei-Überweisung.
            </div>
          )}
          {colleagues !== null && colleagues.length > 0 && (
            <>
              {colleagues.map((c) => (
                <div
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', marginBottom: 8,
                    border: c.id === selectedId ? '2px solid #0E5E56' : '1px solid #e2e8f0',
                    borderRadius: 10, cursor: 'pointer', background: c.id === selectedId ? '#f0fdfa' : 'white',
                  }}
                >
                  <span style={{ width: 36, height: 36, borderRadius: '50%', background: colorForName(c.fullName), color: 'white', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{c.fullName[0]}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{c.fullName}</div>
                    <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{c.fach || 'Allgemeinmedizin'}</div>
                  </div>
                  {c.id === selectedId && <span style={{ color: '#0E5E56' }}>✓</span>}
                </div>
              ))}
              <div className="form-group" style={{ marginTop: 4 }}>
                <textarea className="form-input" rows={2} placeholder="Notiz für den Kollegen/die Kollegin (optional)..." value={note} onChange={(e) => setNote(e.target.value)} style={{ resize: 'none' }} />
              </div>
              <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 10, padding: '10px 12px', fontSize: 11.5, color: '#12746A' }}>
                <strong>DSGVO:</strong> Der Patient wird automatisch über die Weiterleitung informiert.
              </div>
            </>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" type="button" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" type="button" disabled={submitting || !colleagues?.length} onClick={handleSubmit}>Weiterleiten</button>
        </div>
      </div>
    </div>
  );
}

const UEBERWEISEN_FACHRICHTUNGEN = [
  'Kardiologie', 'Neurologie', 'Orthopädie', 'Dermatologie', 'Psychiatrie', 'Innere Medizin',
  'HNO', 'Augenheilkunde', 'Urologie', 'Gynäkologie', 'Radiologie', 'Chirurgie', 'Andere',
];

export function UeberweisenModal({ onClose, onStart }) {
  const [fach, setFach] = useState('');
  const [arzt, setArzt] = useState('');

  function handleSubmit() {
    if (!fach) { showToast('Bitte eine Fachrichtung auswählen', 'error'); return; }
    onStart(fach, arzt.trim());
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">Patient überweisen</div>
          <button className="modal-close" type="button" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <div className="form-label">Fachrichtung</div>
            <select className="form-input" value={fach} onChange={(e) => setFach(e.target.value)}>
              <option value="">Fachrichtung wählen…</option>
              {UEBERWEISEN_FACHRICHTUNGEN.map((f) => <option key={f}>{f}</option>)}
            </select>
          </div>
          <div className="form-group">
            <div className="form-label">Name des Arztes/der Praxis (optional)</div>
            <input className="form-input" value={arzt} onChange={(e) => setArzt(e.target.value)} />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" type="button" onClick={onClose}>Abbrechen</button>
          <button className="btn-primary" type="button" onClick={handleSubmit}>Überweisen</button>
        </div>
      </div>
    </div>
  );
}
