import { useEffect, useState } from 'react';
import { Icon } from './icons';
import Toast from './Toast';
import PraxisView from './PraxisView';
import DashboardView from './DashboardView';
import KalenderView from './KalenderView';
import EinstellungenView from './EinstellungenView';
import { restoreStaffSession, staffSignOut } from './lib/staffAuth';
import logo from '/logo-icon.png';

// Phase 1 built the visual shell only. Phase 2 wires it to a real
// Supabase Auth session -- same pattern secretary-app settled on after
// its own login-screen saga (#710/#711): no in-app login UI of its own,
// since login.html is the one shared staff login both arzt and
// sekretaer actually enter through. No session -> straight to
// login.html, so the same person never sees two different-looking
// login screens depending on how they got there.
//
// doctor.html's real mobile-bottom-nav has 5 items, but Kartei opens as an
// overlay on top of the clinic view rather than being a view of its own --
// that gets added once its own always-visible content exists. Kalender
// (doctor.html's showKalender(), vendor/kartei-tagesuhr.js) is its own
// real nav tab as of Phase 19, same as doctor.html's.
const NAV_ITEMS = [
  { id: 'clinic', label: 'Praxis', icon: 'praxis' },
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'kalender', label: 'Kalender', icon: 'kalender' },
  { id: 'settings', label: 'Einstellungen', icon: 'einstellungen' },
];

function Topbar({ profile, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="topbar">
      <div className="topbar-brand">
        <img src={logo} alt="Logo" className="topbar-logo" />
        <span className="topbar-brand-name">smartordi.chat</span>
        {/* doctor.html builds this from the doctor's own name rather than
            practices.name on purpose: that field is free text typed once at
            registration and often left blank, whereas the doctor's own name
            is always reliably set. */}
        <span className="topbar-practice-name">Ordination {profile.fullName}</span>
      </div>
      <span className="topbar-date">
        {new Date().toLocaleDateString('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}
      </span>
      <div className="topbar-user-menu">
        <button className="topbar-user-chip" onClick={() => setMenuOpen((v) => !v)}>
          <span className="topbar-user-dot" />
          <span className="topbar-user-name">{profile.fullName || '—'}</span>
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
    <div className="view-column">
      <div className="view-header">
        <div className="view-title">{title}</div>
        <div className="view-sub">{sub}</div>
      </div>
      <div className="scroll-content">
        <div className="empty-placeholder">Noch keine Daten verbunden.</div>
      </div>
    </div>
  );
}

export default function App() {
  const [activeView, setActiveView] = useState('clinic');
  const [profile, setProfile] = useState(undefined); // undefined = still checking

  useEffect(() => {
    restoreStaffSession().then((p) => {
      if (p) { setProfile(p); return; }
      window.location.href = '/login';
    });
  }, []);

  // doctor.html's own syncWindowsModeState(): body.windows-mode gates
  // desktop-only typography/layout tweaks (Phase 20's docked Kartei panel,
  // among others) purely off viewport width, re-evaluated on resize.
  useEffect(() => {
    function sync() { document.body.classList.toggle('windows-mode', window.innerWidth >= 1024); }
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  async function handleLogout() {
    await staffSignOut();
    window.location.href = '/login';
  }

  if (!profile) return null; // either still checking, or the effect above is already redirecting

  return (
    <div className="app-shell">
      <Topbar profile={profile} onLogout={handleLogout} />
      <div id="appNavBar">
        <NavButtons activeView={activeView} onSelect={setActiveView} />
      </div>
      <div className="views">
        <div className={`view${activeView === 'clinic' ? ' active' : ''}`}>
          <PraxisView profile={profile} />
        </div>
        <div className={`view${activeView === 'dashboard' ? ' active' : ''}`}>
          <DashboardView profile={profile} />
        </div>
        <div className={`view${activeView === 'kalender' ? ' active' : ''}`}>
          <KalenderView profile={profile} />
        </div>
        <div className={`view${activeView === 'settings' ? ' active' : ''}`}>
          <EinstellungenView profile={profile} />
        </div>
      </div>
      <div className="mobile-bottom-nav">
        <div className="mobile-nav-items">
          <MobileNavButtons activeView={activeView} onSelect={setActiveView} />
        </div>
      </div>
      <Toast />
    </div>
  );
}
