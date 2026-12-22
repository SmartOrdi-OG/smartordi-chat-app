// Icon paths ported verbatim from doctor.html's own inline <svg> markup so
// this shell looks pixel-identical to it. Unlike secretary-app's icons.jsx,
// doctor.html mixes two icon styles (its own custom 100x100 glyphs for the
// mobile-bottom-nav items, plus ordinary 24x24 feather-style icons
// elsewhere) -- each entry here carries its own viewBox/fill/stroke so both
// styles render correctly instead of forcing one shared wrapper on them.
const ICONS = {
  praxis: {
    viewBox: '0 0 100 100', fill: 'currentColor', stroke: 'none',
    content: <path fillRule="evenodd" d="M32 10 H78 A12 12 0 0 1 90 22 V64 A12 12 0 0 1 78 76 H42 L20 92 L26 76 H32 A12 12 0 0 1 20 64 V22 A12 12 0 0 1 32 10 Z M43 22 H57 V33 H76 V47 H57 V60 H43 V47 H24 V33 H43 Z" />,
  },
  kartei: {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2,
    content: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></>,
  },
  dashboard: {
    viewBox: '0 0 100 100', fill: 'none', stroke: 'currentColor', strokeWidth: 7, strokeLinecap: 'round', strokeLinejoin: 'round',
    content: <path d="M 14 60 L 28 60 L 38 24 L 50 80 L 60 32 L 68 60 L 78 60 Q 88 60 88 70 Q 88 80 78 80" />,
  },
  kalender: {
    viewBox: '0 0 100 100', fill: 'none', stroke: 'currentColor',
    content: <><rect x="14" y="20" width="72" height="66" rx="10" fill="none" strokeWidth="6" /><path d="M14 38 H86" strokeWidth="6" /><path d="M32 12 V26 M68 12 V26" strokeWidth="6" strokeLinecap="round" /><rect x="58" y="50" width="18" height="18" rx="4" fill="currentColor" stroke="none" /></>,
  },
  einstellungen: {
    viewBox: '0 0 100 100', fill: 'none', stroke: 'currentColor',
    content: <><path d="M50,8 L86,20 V54 C86,74 70,88 50,96 C30,88 14,74 14,54 V20 Z" strokeWidth="6" /><path d="M 61 36 C 61 30, 39 30, 39 42 C 39 52, 61 48, 61 58 C 61 70, 39 70, 39 64" strokeWidth="9" strokeLinecap="round" /></>,
  },
  logout: {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.3,
    content: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></>,
  },
  chevDown: {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4,
    content: <polyline points="6 9 12 15 18 9" />,
  },
  back: {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.5,
    content: <polyline points="15 18 9 12 15 6" />,
  },
};

export function Icon({ name, size = 16 }) {
  const def = ICONS[name];
  if (!def) return null;
  return (
    <svg
      width={size} height={size} viewBox={def.viewBox}
      fill={def.fill} stroke={def.stroke}
      strokeWidth={def.strokeWidth} strokeLinecap={def.strokeLinecap} strokeLinejoin={def.strokeLinejoin}
    >
      {def.content}
    </svg>
  );
}
