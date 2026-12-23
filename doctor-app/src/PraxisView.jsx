import { useEffect, useRef, useState } from 'react';
import PatientChatPane from './PatientChatPane';
import { listPatients, searchPatients } from './lib/patientsData';
import { colorForName } from './lib/avatarColor';

function PatientItem({ p, active, onClick }) {
  const name = p.fullName || p.name || '?';
  return (
    <div className={`patient-item${active ? ' active' : ''}`} onClick={onClick}>
      <div className="avatar" style={{ background: colorForName(name) }}>{name[0]}</div>
      <div className="patient-info">
        <div className="patient-name">{name}</div>
        <div className="patient-preview">{p.fach || 'Patient'}</div>
      </div>
    </div>
  );
}

// Phase 3 of the doctor.html -> React port: the real Praxis view (patient
// roster + chat), mirroring secretary-app's own Phase 3. Kept deliberately
// simple for now -- no "Heute"/Vertretung-aware grouping, transfer badges
// or per-patient message-preview/unread sorting yet (those read from
// Termine/Vertretung data this app doesn't have wired up yet); just an
// alphabetical roster + the chat thread, same starting scope
// secretary-app's own patient list had before its later phases.
export default function PraxisView({ profile }) {
  const [patients, setPatients] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const searchTimer = useRef(null);

  useEffect(() => {
    listPatients().then((list) => {
      setPatients(list);
      setLoadingList(false);
    });
  }, []);

  function onSearchInput(value) {
    setQuery(value);
    clearTimeout(searchTimer.current);
    const q = value.trim();
    if (!q) { setSearchResults(null); return; }
    searchTimer.current = setTimeout(async () => {
      setSearchResults(await searchPatients(q, 50));
    }, 250);
  }

  const rows = searchResults !== null ? searchResults : patients;

  return (
    <div className={`praxis-split${selectedPatient ? ' chat-open' : ''}`}>
      <div className="clinic-sidebar">
        <div className="sidebar-header">
          <div className="sidebar-title">Praxis</div>
          <div className="search-box">
            <span className="search-icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            </span>
            <input type="text" placeholder="Patient suchen..." value={query} onChange={(e) => onSearchInput(e.target.value)} />
          </div>
        </div>
        <div className="patient-list scrollbar">
          {loadingList && searchResults === null && <div className="empty-placeholder">Lädt...</div>}
          {!loadingList && rows.length === 0 && <div className="empty-placeholder">{searchResults !== null ? 'Keine Treffer' : 'Noch keine Patienten'}</div>}
          {rows.map((p) => (
            <PatientItem key={p.id} p={p} active={selectedPatient && selectedPatient.id === p.id} onClick={() => setSelectedPatient(p)} />
          ))}
        </div>
      </div>
      {selectedPatient
        ? <PatientChatPane patient={selectedPatient} onBack={() => setSelectedPatient(null)} doctorName={profile.fullName} doctorId={profile.id} />
        : <div className="chat-area" style={{ alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 13 }}>Wählen Sie einen Patienten aus der Liste</div>}
    </div>
  );
}
