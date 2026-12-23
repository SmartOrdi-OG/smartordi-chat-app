import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { getMessagesForPatient, sendMessageToPatient } from './lib/patientsData';
import { colorForName } from './lib/avatarColor';
import { showToast } from './lib/toast';
import { getPatientDocumentFile, triggerFileDownload } from './lib/documentsData';
import KarteiPanel from './KarteiPanel';
import { WeiterleitenModal, UeberweisenModal } from './PatientOverviewActions';

// Mirrors doctor.html's msgRowHtml()'s 'doc'/'uw' branches -- a document
// attached to a chat message (a patient's own upload, or a generated
// Rezept/Überweisung/Attest sent instead of printed). Clickable only once
// a real docId exists (downloadKarteiDocument() reads patient_documents).
function DocCard({ m, onDownload, downloading }) {
  return (
    <div className="doc-msg" onClick={m.docId ? () => onDownload(m) : undefined} style={m.docId ? { cursor: downloading ? 'wait' : 'pointer' } : undefined}>
      <span className="doc-icon">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
      </span>
      <div className="doc-info">
        <div className="doc-name">{m.filename}</div>
        <div className="doc-size">{m.sub || 'PDF'}</div>
      </div>
    </div>
  );
}

// Mirrors doctor.html's own clinic chat pane (#view-clinic's chat-area),
// simplified for this phase: plain text messages only, no Aktionen menu
// (Atteste/Impfung/Dokumente) yet -- those are later phases, same order
// secretary-app's own port added them in. Phase 4 adds the "Kartei
// öffnen" action (#karteiBtn), opening the first Kartei slice. Phase 18
// adds the "Weiterleiten"/"Überweisen" quick-pickers -- modals here rather
// than doctor.html's always-visible #patientOverviewPane sidebar (that
// pane's "Nächste Termine" list/floating chat popup were never ported;
// selecting a patient already opens the chat thread directly). Submitting
// "Überweisen" opens the Kartei straight into a pre-filled Überweisung tab
// (see karteiInitialTab/karteiUeberweisungPrefill below). Phase 20 adds
// doctor.html's "windows-mode": at >=1024px Kartei is always shown docked
// beside the chat (not behind "Kartei öffnen"), following whichever
// patient is selected -- isDesktopWidth()'s own breakpoint, same event
// doctor.html's own syncWindowsModeState() listens for.
function isDesktopWidth() {
  return window.innerWidth >= 1024;
}

export default function PatientChatPane({ patient: initialPatient, onBack, doctorName, doctorId }) {
  const [patient, setPatient] = useState(initialPatient);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => isDesktopWidth());
  const [karteiOpen, setKarteiOpen] = useState(false);
  const [karteiInitialTab, setKarteiInitialTab] = useState(null);
  const [karteiUeberweisungPrefill, setKarteiUeberweisungPrefill] = useState(null);
  // Bumped on every "Überweisen" submit so <KarteiPanel>'s key changes even
  // when the patient (and so karteiOpen) hasn't -- on desktop Kartei stays
  // mounted continuously, so without this its activeTab/ueberweisungPrefill
  // (both read once via KarteiPanel's own lazy useState initializer) would
  // never pick up a second quick-picker submission for the same patient.
  const [karteiGeneration, setKarteiGeneration] = useState(0);
  const [transferOpen, setTransferOpen] = useState(false);
  const [ueberweisenOpen, setUeberweisenOpen] = useState(false);
  const scrollRef = useRef(null);
  const textareaRef = useRef(null);

  function closeKartei() {
    setKarteiOpen(false);
    setKarteiInitialTab(null);
    setKarteiUeberweisungPrefill(null);
  }

  useEffect(() => {
    function onResize() { setIsDesktop(isDesktopWidth()); }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // karteiOpen is a mobile-only concept (desktop visibility is isDesktop
  // alone, see the render condition below) -- reset it on every breakpoint
  // crossing so a "Kartei öffnen"/Überweisen open from one side doesn't
  // leak into the other (e.g. Überweisen sets karteiOpen=true while
  // desktop, then narrowing the window would otherwise show it stuck open
  // as a full-width mobile overlay covering the chat).
  useEffect(() => {
    setKarteiOpen(false);
  }, [isDesktop]);

  useEffect(() => {
    setPatient(initialPatient);
    // doctor.html's own selectPatient(): a newly-selected patient's Kartei
    // always lands back on Verlauf, discarding any previous tab/prefill.
    setKarteiInitialTab(null);
    setKarteiUeberweisungPrefill(null);
  }, [initialPatient]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getMessagesForPatient(patient.id).then((msgs) => {
      if (!cancelled) {
        setMessages(msgs);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [patient.id]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  const name = patient.fullName || patient.name || '?';
  const color = colorForName(name);
  const [downloadingId, setDownloadingId] = useState(null);

  async function handleDownloadDoc(m) {
    if (!m.docId || downloadingId) return;
    setDownloadingId(m.docId);
    try {
      const file = await getPatientDocumentFile(m.docId);
      if (!file || !file.base64) { showToast('Dokument konnte nicht geladen werden', 'error'); return; }
      await triggerFileDownload(file.filename || m.filename, file.mimeType, file.base64);
    } catch {
      showToast('Dokument konnte nicht geladen werden', 'error');
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    const optimistic = { id: 'pending-' + Date.now(), out: true, text, time: new Date().toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }), pending: true };
    setMessages((m) => [...m, optimistic]);
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = '34px';
    try {
      const saved = await sendMessageToPatient(patient.id, text);
      setMessages((m) => m.map((msg) => (msg.id === optimistic.id ? saved : msg)));
    } catch {
      showToast('Nachricht konnte nicht gesendet werden', 'error');
      setMessages((m) => m.filter((msg) => msg.id !== optimistic.id));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chat-area">
      <div className="chat-thread">
        <div className="chat-header">
          <button className="chat-back-btn" type="button" onClick={onBack}>‹</button>
          <div className="avatar" style={{ width: 34, height: 34, fontSize: 13, background: color }}>{name[0]}</div>
          <div>
            <div className="chat-patient-name">{name}</div>
            <div className="chat-patient-sub">{patient.fach || 'Patient'}</div>
          </div>
          <div className="chat-actions">
            <button className="action-btn kartei-oeffnen-btn" type="button" onClick={() => setKarteiOpen(true)}>
              <Icon name="kartei" size={14} /> Kartei öffnen
            </button>
            <button className="action-btn" type="button" onClick={() => setTransferOpen(true)}>Weiterleiten</button>
            <button className="action-btn" type="button" onClick={() => setUeberweisenOpen(true)}>Überweisen</button>
          </div>
        </div>
        <div className="messages" ref={scrollRef}>
          {!loading && messages.length === 0 && (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: '#94a3b8', fontSize: 13 }}>Noch keine Nachrichten</div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`msg-row${m.out ? ' out' : ''}`}>
              {!m.out && <div className="avatar" style={{ width: 28, height: 28, fontSize: 11, background: color, marginBottom: 2 }}>{name[0]}</div>}
              <div>
                {m.type === 'doc' && (
                  <div className="msg-bubble"><DocCard m={m} onDownload={handleDownloadDoc} downloading={downloadingId === m.docId} /></div>
                )}
                {m.type === 'uw' && (
                  <div className="msg-bubble">
                    {m.text}
                    <div style={{ marginTop: 6 }}><DocCard m={m} onDownload={handleDownloadDoc} downloading={downloadingId === m.docId} /></div>
                  </div>
                )}
                {m.type !== 'doc' && m.type !== 'uw' && <div className="msg-bubble">{m.text}</div>}
                <span className="msg-time">{m.time}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="chat-input-area">
          <div className="input-row">
            <textarea
              ref={textareaRef}
              className="msg-input"
              placeholder="Nachricht schreiben..."
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = Math.min(e.target.scrollHeight, 110) + 'px';
              }}
            />
            <button className="send-btn" type="button" disabled={!input.trim() || sending} onClick={handleSend}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>
            </button>
          </div>
        </div>
      </div>
      {(karteiOpen || isDesktop) && (
        <KarteiPanel
          key={patient.id + '-' + karteiGeneration}
          patient={patient}
          onClose={closeKartei}
          onPatientUpdated={setPatient}
          doctorName={doctorName}
          doctorId={doctorId}
          initialTab={karteiInitialTab}
          ueberweisungPrefill={karteiUeberweisungPrefill}
        />
      )}
      {transferOpen && (
        <WeiterleitenModal patient={patient} doctorId={doctorId} onClose={() => setTransferOpen(false)} />
      )}
      {ueberweisenOpen && (
        <UeberweisenModal
          onClose={() => setUeberweisenOpen(false)}
          onStart={(fach, arzt) => {
            setUeberweisenOpen(false);
            setKarteiInitialTab('ueberweisung');
            setKarteiUeberweisungPrefill({ fach, an: arzt });
            setKarteiGeneration((g) => g + 1);
            setKarteiOpen(true);
          }}
        />
      )}
    </div>
  );
}
