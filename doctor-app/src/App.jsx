import { useState } from 'react';
import { Icon } from './icons';
import logo from '/logo-icon.png';

// Phase 1 scope: visual shell only -- topbar + nav + three placeholder
// views, no real data/auth wired up yet (same approach secretary-app's
// own Phase 1 took). doctor.html's real mobile-bottom-nav has 5 items,
// but two of them (Kartei, Kalender) open as overlays on top of the
// clinic view rather than being views of their own -- those get added
// once their real content exists; for now the nav only covers the three
// actual view containers doctor.html has (view-clinic/-dashboard/-settings).
const NAV_ITEMS = [
  { id: 'clinic', label: 'Praxis', icon: 'praxis' },
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'settings', label: 'Einstellungen', icon: 'einstellungen' },
];

function Topbar({ userName, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="topbar">
      <div className="topbar-brand">
        <img src={logo} alt="Logo" className="topbar-logo" />
        <span className="topbar-brand-name">smartordi.chat</span>
        <span className="topbar-practice-name">Ordination {userName}</span>
      </div>
      <span className="topbar-date">
        {new Date().toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}
      </span>
      <div className="topbar-user-menu">
        <button className="topbar-user-chip" onClick={() => setMenuOpen((v) => !v)}>
          <span className="topbar-user-dot" />
          <span className="topbar-user-name">{userName || '—'}</span>
          <span className="topbar-user-chev"><Icon name="chevDown" size={12} /></span>
        </button>
        <div className={`topbar-user-dropdown${menuOpen ? ' show' : ''}`}>
          <button className="topbar-user-dropdown-item" onClick={onLogout}>
            <Icon name="logout" size={13} /> Abmelden
          </button>
        </div>
      </div>
    </div>
  );
}

function NavButtons({ activeView, onSelect }) {
  return NAV_ITEMS.map((item) => (
    <button
      key={item.id}
      className={`nav-tab${activeView === item.id ? ' active' : ''}`}
      onClick={() => onSelect(item.id)}
    >
      <span className="nav-tab-icon"><Icon name={item.icon} size={20} /></span>
      {item.label}
    </button>
  ));
}

function MobileNavButtons({ activeView, onSelect }) {
  return NAV_ITEMS.map((item) => (
    <button
      key={item.id}
      className={`mobile-nav-item${activeView === item.id ? ' active' : ''}`}
      onClick={() => onSelect(item.id)}
    >
      <span className="mnav-icon"><Icon name={item.icon} size={20} /></span>
      {item.label}
    </button>
  ));
}

function PlaceholderView({ title, sub }) {
  return (
    <>
      <div className="view-header">
        <div className="view-title">{title}</div>
        <div className="view-sub">{sub}</div>
      </div>
      <div className="scroll-content">
        <div className="empty-placeholder">Noch keine Daten verbunden.</div>
      </div>
    </>
  );
}

export default function App() {
  // TEMP (Phase 1): no real Supabase Auth session yet -- wired up in the
  // next phase, same order secretary-app's own port followed.
  const [activeView, setActiveView] = useState('clinic');
  const userName = 'Dr. Test';

  return (
    <div className="app-shell">
      <Topbar userName={userName} onLogout={() => {}} />
      <div id="appNavBar">
        <NavButtons activeView={activeView} onSelect={setActiveView} />
      </div>
      <div className="views">
        <div className={`view${activeView === 'clinic' ? ' active' : ''}`}>
          <PlaceholderView title="Praxis" sub="Patienten & Nachrichten" />
        </div>
        <div className={`view${activeView === 'dashboard' ? ' active' : ''}`}>
          <PlaceholderView title="Dashboard" sub="Übersicht & Statistiken" />
        </div>
        <div className={`view${activeView === 'settings' ? ' active' : ''}`}>
          <PlaceholderView title="Einstellungen" sub="Praxisprofil & Konto" />
        </div>
      </div>
      <div className="mobile-bottom-nav">
        <div className="mobile-nav-items">
          <MobileNavButtons activeView={activeView} onSelect={setActiveView} />
        </div>
      </div>
    </div>
  );
}
