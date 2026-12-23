// Mirrors vendor/cdss-followup-reminders.js's detectFollowupReminder(),
// same port already used by secretary-app's own lib/followupReminders.js
// for the Übersicht "Kontrollpatienten fällig" worklist -- here it drives
// Kartei Verlauf's own "Kontroll-Erinnerung" banner for whichever single
// patient is currently open, so only the detection function itself (not
// secretary-app's practice-wide computeRecallList()) is needed.
export const CHRONIC_CONDITIONS = [
  { id: 'diabetes', label: 'Diabetes', keywords: ['diabetes'], months: 6 },
  { id: 'hypertonie', label: 'Hypertonie', keywords: ['hypertonie', 'bluthochdruck'], months: 6 },
  { id: 'hypothyreose', label: 'Schilddrüsenunterfunktion', keywords: ['hypothyreose', 'schilddrüsenunterfunktion'], months: 12 },
  { id: 'asthmacopd', label: 'Asthma/COPD', keywords: ['asthma', 'copd'], months: 12 },
];

function monthsBetween(from, to) {
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
}

// visits: array of {date, diag} for ONE patient. Returns null if nothing
// applies, else the single most-overdue match:
// {label, monthsSince, thresholdMonths, overdueBy}.
export function detectFollowupReminder(visits, now) {
  if (!visits || !visits.length) return null;
  now = now || new Date();
  const lastDateStr = visits.reduce((max, v) => (v.date > max ? v.date : max), visits[0].date);
  const monthsSince = monthsBetween(new Date(lastDateStr), now);
  const allDiagText = visits.map((v) => (v.diag || '').toLowerCase()).join(' | ');

  let best = null;
  CHRONIC_CONDITIONS.forEach((c) => {
    if (!c.keywords.some((k) => allDiagText.includes(k))) return;
    if (monthsSince < c.months) return;
    const overdueBy = monthsSince - c.months;
    if (!best || overdueBy > best.overdueBy) best = { label: c.label, monthsSince, thresholdMonths: c.months, overdueBy };
  });
  return best;
}
