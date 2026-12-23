import { useEffect, useState } from 'react';
import { Icon } from './icons';
import { colorForName } from './lib/avatarColor';
import { getNoShowCount, updatePatientCave } from './lib/patientsData';
import { showToast } from './lib/toast';
import KarteiVerlauf from './KarteiVerlauf';
import KarteiAnamnese from './KarteiAnamnese';
import KarteiRezept from './KarteiRezept';
import KarteiImpfung from './KarteiImpfung';
import KarteiDokumente from './KarteiDokumente';
import KarteiLabor from './KarteiLabor';
import KarteiMkp from './KarteiMkp';
import KarteiPflegefreistellung from './KarteiPflegefreistellung';
import KarteiArbeitsunfaehigkeit from './KarteiArbeitsunfaehigkeit';
import KarteiUeberweisung from './KarteiUeberweisung';
import KarteiSuche from './KarteiSuche';
import KarteiReportModal from './KarteiReportModal';
import { exportPatientCsv } from './lib/reportData';
import { getImpfungenForPatient } from './lib/impfungenData';
import { getVisitsForPatient } from './lib/visitsData';

const GESCHLECHT_LABELS = { m: 'Männlich', w: 'Weiblich', d: 'Divers' };

function KRow({ label, value }) {
  return (
    <div className="k-row">
      <span className="k-label">{label}</span>
      <span className="k-value">{value || '—'}</span>
    </div>
  );
}

// Phase 4 of the doctor.html -> React port built the Kartei (digital
// patient record)'s real Stammdaten card, reusing data already fetched for
// the Praxis roster plus a couple of fields that only Kartei needs
// (Diagnosen/Allergie/Cave/no-show count). Phase 7 added a real tab bar
// (Verlauf active, Anamnese/Rezept/Mehr shown locked) and the Verlauf tab's
// own visit-history list/"Neue Behandlung" form (KarteiVerlauf.jsx). Phase 8
// made Anamnese a real, switchable tab too -- read-only display of the
// patient's own submitted questionnaire (KarteiAnamnese.jsx); doctor-side
// editing stays deferred. Phase 9 made Rezept real too (KarteiRezept.jsx) --
// the Kassenrezept form, non-blocking CDSS alerts, Drucken/Per Chat senden.
// Phase 10 added Impfung (KarteiImpfung.jsx) -- vaccination history, a
// due-vaccines warning, an inline entry form, and Impfpass PDF printing.
// Phase 11 added Dokumente (KarteiDokumente.jsx) -- the real, Supabase-
// backed patient_documents list/upload/download, shared with what the
// patient sees in their own Dokumente tab. Phase 12 added Labor
// (KarteiLabor.jsx) -- a category-filtered lens over that same table
// (category='befund') plus read-only imported patient_lab_results values.
// Phase 13 added MKP (KarteiMkp.jsx) -- the 13 standard Austrian
// pediatric checkups (mkp_untersuchungen), staff-only, never shown to
// the patient. Phase 14 added the two Atteste tabs
// (KarteiPflegefreistellung.jsx/KarteiArbeitsunfaehigkeit.jsx) --
// Pflegefreistellung (§16 UrlG) and Arbeitsunfähigkeitsmeldung, each with
// Drucken/Per Chat senden, same pattern as Rezept. Phase 15 added
// Überweisung (KarteiUeberweisung.jsx) -- the ÖGK referral form/PDF, as a
// normal top-level tab like every other formerly-"Mehr"-only tab before
// it. doctor.html itself also has a "Patient überweisen" quick-picker in
// its separate chat-overview pane that pre-fills this same tab (and a
// related "Patient weiterleiten" internal-colleague transfer feature) --
// both live in PatientChatPane.jsx/PatientOverviewActions.jsx as of Phase
// 18, since they're a genuinely different UI area, not the Kartei tab
// itself; this panel only accepts the resulting initialTab/
// ueberweisungPrefill props so that quick-picker can jump straight to a
// pre-filled Überweisung tab instead of a doctor finding it themselves.
// Phase 16 added "Suche" (KarteiSuche.jsx) -- a
// practice-wide Name/SV-Nummer/Geburtsdatum patient lookup, independent of
// the already-rendered sidebar list; picking a result re-points this SAME
// open Kartei overlay at that patient (see the local `patient` state
// below), exactly like doctor.html's own openKarteiForPatient() does to
// its single global Kartei DOM, without needing to also switch which chat
// thread is open behind it.
// Phase 17 added the two action buttons every other formerly-"Mehr"-tab
// phase left locked -- "Als PDF" (KarteiReportModal.jsx, a full à-la-carte
// "Bericht senden": pick sections, send to the patient's chat/e-mail or a
// free-typed external doctor's e-mail via the real send-report-email Edge
// Function, and/or just download) and "Als CSV" (exportPatientCsv(),
// lib/reportData.js -- a one-row Stammdaten/Impfungen/Krankengeschichte
// download, same as doctor.html's own). Unlike every other e-mail-shaped
// feature touched so far in this project (Überweisung's dropped "E-Mail
// senden" checkbox was purely decorative), this one actually sends real
// mail -- see KarteiReportModal.jsx's own header comment for the two
// safeguards carried over faithfully from the vendor source.
// doctor.html's own Kartei is still bigger than this (a permanently-docked
// "windows-mode" desktop layout) -- deliberately deferred, same
// incremental approach as secretary-app's own port.
// Presented as a single slide-in overlay on every screen size, rather than
// doctor.html's own desktop-vs-mobile split (a permanently-docked sidebar
// in "windows-mode", a full-screen slide-in elsewhere) -- that windows-mode
// multi-window system doesn't exist in doctor-app yet.
export default function KarteiPanel({ patient: patientProp, onClose, onPatientUpdated, doctorName, doctorId, initialTab, ueberweisungPrefill }) {
  const [patient, setPatient] = useState(patientProp);
  const [activeTab, setActiveTab] = useState(initialTab || 'verlauf');
  const [noShowCount, setNoShowCount] = useState(0);
  const [caveEditing, setCaveEditing] = useState(false);
  const [caveInput, setCaveInput] = useState(patientProp.cave || '');
  const [savingCave, setSavingCave] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  async function handleExportCsv() {
    const [impfungen, visits] = await Promise.all([getImpfungenForPatient(patient.id), getVisitsForPatient(patient.id)]);
    exportPatientCsv(patient, impfungen, visits);
    showToast('Patientendaten exportiert');
  }

  // Follows the chat's own patient when a DIFFERENT chat is opened behind
  // this Kartei (same patient id -> no-op, so an in-place edit below
  // doesn't get clobbered by this effect re-running).
  useEffect(() => {
    setPatient(patientProp);
  }, [patientProp.id]);

  useEffect(() => {
    getNoShowCount(patient.id).then(setNoShowCount);
  }, [patient.id]);

  // Suche's "Kartei öffnen" re-points the Kartei overlay at a different
  // patient entirely -- update the parent chat pane's own patient state
  // too ONLY if it's still showing the same patient this Kartei was
  // originally opened for; otherwise a Suche-selected patient would wrongly
  // overwrite an unrelated chat thread's state.
  function openPatientHere(nextPatient) {
    setPatient(nextPatient);
    setActiveTab('verlauf');
    showToast('Kartei geöffnet: ' + (nextPatient.fullName || nextPatient.name || ''));
  }

  function updatePatientHere(updated) {
    setPatient(updated);
    if (updated.id === patientProp.id) onPatientUpdated(updated);
  }

  const name = patient.fullName || patient.name || '?';
  const age = patient.dob ? new Date().getFullYear() - new Date(patient.dob).getFullYear() : null;
  const dobFmt = patient.dob ? new Date(patient.dob).toLocaleDateString('de-AT') : '—';

  async function saveCave() {
    setSavingCave(true);
    try {
      await updatePatientCave(patient.id, caveInput.trim());
      updatePatientHere({ ...patient, cave: caveInput.trim() || null });
      setCaveEditing(false);
      showToast('Cave-Hinweis gespeichert', 'success');
    } catch {
      showToast('Speichern fehlgeschlagen', 'error');
    } finally {
      setSavingCave(false);
    }
  }

  return (
    <div className="kartei-panel open">
      <div className="kartei-header">
        <div className="kartei-header-left">
          <div className="kartei-header-icon"><Icon name="kartei" size={14} /></div>
          <div>
            <div className="kartei-header-title">Digitale Kartei</div>
            <div className="kartei-header-sub">smartordi.eu</div>
          </div>
        </div>
        <button className="kartei-close" type="button" onClick={onClose}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </button>
      </div>

      <div className="kartei-patient-bar">
        <div className="kartei-avatar" style={{ background: colorForName(name) }}>{name[0]}</div>
        <div>
          <div className="kartei-patient-name">{name}</div>
          <div className="kartei-patient-meta">{patient.fach || 'Patient'}</div>
        </div>
      </div>

      <div className="kartei-tabs">
        <button type="button" className={`kartei-tab${activeTab === 'verlauf' ? ' active' : ''}`} onClick={() => setActiveTab('verlauf')}>Verlauf</button>
        <button type="button" className={`kartei-tab${activeTab === 'anamnese' ? ' active' : ''}`} onClick={() => setActiveTab('anamnese')}>Anamnese</button>
        <button type="button" className={`kartei-tab${activeTab === 'rezept' ? ' active' : ''}`} onClick={() => setActiveTab('rezept')}>Rezept</button>
        <button type="button" className={`kartei-tab${activeTab === 'impfung' ? ' active' : ''}`} onClick={() => setActiveTab('impfung')}>Impfung</button>
        <button type="button" className={`kartei-tab${activeTab === 'dokumente' ? ' active' : ''}`} onClick={() => setActiveTab('dokumente')}>Dokumente</button>
        <button type="button" className={`kartei-tab${activeTab === 'labor' ? ' active' : ''}`} onClick={() => setActiveTab('labor')}>Labor</button>
        <button type="button" className={`kartei-tab${activeTab === 'mkp' ? ' active' : ''}`} onClick={() => setActiveTab('mkp')}>MKP</button>
        <button type="button" className={`kartei-tab${activeTab === 'pflegefreistellung' ? ' active' : ''}`} onClick={() => setActiveTab('pflegefreistellung')}>Pflegefreistellung</button>
        <button type="button" className={`kartei-tab${activeTab === 'arbeitsunfaehigkeit' ? ' active' : ''}`} onClick={() => setActiveTab('arbeitsunfaehigkeit')}>Arbeitsunfähigkeit</button>
        <button type="button" className={`kartei-tab${activeTab === 'ueberweisung' ? ' active' : ''}`} onClick={() => setActiveTab('ueberweisung')}>Überweisung</button>
        <button type="button" className={`kartei-tab${activeTab === 'suche' ? ' active' : ''}`} onClick={() => setActiveTab('suche')}>Suche</button>
        <button type="button" className="kartei-tab" title="Bericht zusammenstellen — Inhalte auswählen und per Chat senden oder herunterladen" onClick={() => setReportOpen(true)}>Als PDF</button>
        <button type="button" className="kartei-tab" title="Patientendaten als CSV — für den Import in ein anderes (Smartordi-)System" onClick={handleExportCsv}>Als CSV</button>
      </div>

      <div className="kartei-body">
        {activeTab === 'verlauf' && (
          <>
            <div className="k-section">
              <div className="k-section-title">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                Stammdaten — vom Patienten ausgefüllt
              </div>
              <KRow label="Name" value={name} />
              <KRow label="Geburtsdatum" value={patient.dob ? `${dobFmt} (${age} J.)` : null} />
              <KRow label="Geschlecht" value={GESCHLECHT_LABELS[patient.geschlecht]} />
              <KRow label="Telefon" value={patient.tel} />
              <KRow label="Adresse" value={patient.adresse} />
            </div>

            <div className="k-section">
              <div className="k-section-title">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                Versicherung
              </div>
              <KRow label="Träger" value={patient.versicherung} />
              <KRow label="SV-Nummer" value={patient.svnr} />
              {noShowCount > 0 && <KRow label="Versäumte Termine" value={noShowCount} />}
            </div>

            <div className="k-section">
              <div className="k-section-title">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg>
                Medizinische Hinweise
              </div>
              <KRow label="Blutgruppe" value={patient.blutgruppe} />
              <KRow label="Diagnosen" value={patient.diagnosen} />
              {patient.allergie && <div className="k-alert">{patient.allergie}</div>}
              {!caveEditing && patient.cave && <div className="k-alert" style={{ background: '#fef2f2', border: '1px solid #fca5a5', color: '#7f1d1d' }}>⚠ CAVE: {patient.cave}</div>}
              {!caveEditing && (
                <div style={{ marginTop: 6 }}>
                  <button type="button" onClick={() => { setCaveInput(patient.cave || ''); setCaveEditing(true); }} style={{ background: 'none', border: 'none', color: '#0E5E56', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>✎ Cave-Hinweis bearbeiten</button>
                </div>
              )}
              {caveEditing && (
                <div style={{ marginTop: 8 }}>
                  <textarea
                    rows={2} value={caveInput} onChange={(e) => setCaveInput(e.target.value)}
                    placeholder="z.B. Patient reagiert aggressiv, Hörgerät - laut ansprechen ..."
                    style={{ width: '100%', boxSizing: 'border-box', fontSize: 12.5, fontFamily: 'inherit', padding: 8, border: '1px solid var(--border)', borderRadius: 8, resize: 'vertical' }}
                  />
                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button type="button" className="btn-primary" style={{ padding: '6px 16px', fontSize: 12.5 }} disabled={savingCave} onClick={saveCave}>{savingCave ? 'Speichert...' : 'Speichern'}</button>
                    <button type="button" className="btn-secondary" style={{ padding: '6px 16px', fontSize: 12.5 }} onClick={() => setCaveEditing(false)}>Abbrechen</button>
                  </div>
                </div>
              )}
            </div>

            {patient.legacyHistory && (
              <div className="k-section" style={{ background: '#fefce8', borderLeft: '4px solid #ca8a04' }}>
                <div className="k-section-title" style={{ color: '#854d0e', borderBottomColor: '#ca8a04' }}>Übernommen aus Altsystem — bitte prüfen</div>
                <div style={{ fontSize: 12, color: '#713f12', whiteSpace: 'pre-wrap' }}>{patient.legacyHistory}</div>
              </div>
            )}

            <KarteiVerlauf patient={patient} doctorName={doctorName} />
          </>
        )}

        {activeTab === 'anamnese' && <KarteiAnamnese patient={patient} />}
        {activeTab === 'rezept' && <KarteiRezept patient={patient} doctorId={doctorId} />}
        {activeTab === 'impfung' && <KarteiImpfung patient={patient} doctorId={doctorId} />}
        {activeTab === 'dokumente' && <KarteiDokumente patient={patient} doctorId={doctorId} />}
        {activeTab === 'labor' && <KarteiLabor patient={patient} doctorId={doctorId} />}
        {activeTab === 'mkp' && <KarteiMkp patient={patient} doctorId={doctorId} />}
        {activeTab === 'pflegefreistellung' && <KarteiPflegefreistellung patient={patient} doctorId={doctorId} />}
        {activeTab === 'arbeitsunfaehigkeit' && <KarteiArbeitsunfaehigkeit patient={patient} doctorId={doctorId} />}
        {activeTab === 'ueberweisung' && <KarteiUeberweisung patient={patient} doctorId={doctorId} initialFach={ueberweisungPrefill?.fach} initialAn={ueberweisungPrefill?.an} />}
        {activeTab === 'suche' && <KarteiSuche onOpenPatient={openPatientHere} />}
      </div>

      {reportOpen && <KarteiReportModal patient={patient} doctorId={doctorId} onClose={() => setReportOpen(false)} />}
    </div>
  );
}
