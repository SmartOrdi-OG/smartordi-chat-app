import { useEffect, useState } from 'react';
import { getActivePatientCount, getTotalMessageCount } from './lib/patientsData';
import { listTermineForDoctorOnDate } from './lib/termineData';
import logo from '/logo-icon.png';

const STATUS_LABEL = { bestaetigt: 'Bestätigt', abgesagt: 'Abgesagt', nicht_erschienen: 'Nicht erschienen' };

function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Phase 5 of the doctor.html -> React port: the first real slice of
// #view-dashboard. Deliberately only its header/stats-grid/"Heutige
// Termine" card for now -- the DSGVO compliance bar and Vertretung
// quick-access card are static/not-yet-built features, the activity feed
// has no real data source, and "Tagesplan" reuses tu-appt-card's visual
// language from vendor/kartei-tagesuhr.js's own canvas-based day/week/
// month calendar (#tuHome) -- a much bigger feature on its own, left for
// a later phase same as the rest of this incremental port.
export default function DashboardView({ profile }) {
  const [patientCount, setPatientCount] = useState(0);
  const [messageCount, setMessageCount] = useState(0);
  const [termine, setTermine] = useState([]);
  const [loadingTermine, setLoadingTermine] = useState(true);

  useEffect(() => {
    getActivePatientCount().then(setPatientCount);
    getTotalMessageCount().then(setMessageCount);
    listTermineForDoctorOnDate(profile.id, todayStr()).then((list) => {
      setTermine(list);
      setLoadingTermine(false);
    });
  }, [profile.id]);

  return (
    <div className="dashboard">
      <div className="dash-header">
        <img src={logo} alt="Logo" className="dash-logo" />
        <div>
          <div className="dash-title">
            Guten Morgen
            <span>{profile.fullName}</span>
          </div>
          <div className="dash-subtitle">
            {new Date().toLocaleDateString('de-AT', { day: 'numeric', month: 'long', year: 'numeric' })}
          </div>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon" style={{ background: '#f5f3ff', color: '#7c3aed' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
          </div>
          <div className="stat-value">{termine.length}</div>
          <div className="stat-label">Termine heute</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ background: '#fefce8', color: '#ca8a04' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          </div>
          <div className="stat-value">{patientCount}</div>
          <div className="stat-label">Aktive Patienten</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon" style={{ background: '#EAF4F1', color: '#0E5E56' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
          </div>
          <div className="stat-value">{messageCount}</div>
          <div className="stat-label">Nachrichten gesamt</div>
        </div>
      </div>

      <div className="dash-grid">
        <div className="dash-grid-main">
          <div className="dash-card">
            <div className="dash-card-header">
              Heutige Termine
            </div>
            <div className="dash-card-body" style={{ padding: '8px 20px' }}>
              {loadingTermine && <div className="empty-placeholder">Lädt...</div>}
              {!loadingTermine && termine.length === 0 && <div className="empty-placeholder">Keine Termine heute</div>}
              {!loadingTermine && termine.map((t) => (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                  <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 600, width: 42, flexShrink: 0 }}>{t.time}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-1)' }}>{t.patient}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-2)' }}>{t.art || '—'}</div>
                  </div>
                  {STATUS_LABEL[t.status] && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-2)' }}>{STATUS_LABEL[t.status]}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
