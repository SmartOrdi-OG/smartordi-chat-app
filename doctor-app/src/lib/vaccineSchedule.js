// Ported verbatim from secretary-app/src/lib/vaccineSchedule.js (itself
// mirroring secretary.html's VACCINE_SCHEDULE/VACCINE_SCHEDULE_MAX_AGE_DAYS/
// dueVaccinationsForPatient()) -- the Impfpass/vaccine-schedule due-date
// subsystem, now also the Kartei Impfung tab's own due-vaccines warning.
export const VACCINE_SCHEDULE = [
  { key: 'sechsfach', name: '6-fach (Diphtherie-Tetanus-Pertussis-Hib-Polio-Hepatitis B)', doses: [
    { label: 'D1', minDay: 90 }, { label: 'D2', minDay: 150 }, { label: 'D3', minDay: 330 },
    { label: 'A1', minDay: 2190 }, { label: 'A2', minDay: 5110 },
  ] },
  { key: 'pneumokokken', name: 'Pneumokokken', doses: [
    { label: 'D1', minDay: 90 }, { label: 'D2', minDay: 146 }, { label: 'D3', minDay: 360 },
  ] },
  { key: 'rotavirus', name: 'Rotavirus', doses: [
    { label: 'D1', minDay: 42 }, { label: 'D2', minDay: 70 },
  ] },
  { key: 'mmr', name: 'MMR (Masern-Mumps-Röteln)', doses: [
    { label: 'D1', minDay: 365 }, { label: 'D2', minDay: 455 },
  ] },
  { key: 'varizellen', name: 'Varizellen (Windpocken)', doses: [
    { label: 'D1', minDay: 365 }, { label: 'D2', minDay: 407 },
  ] },
  { key: 'meningokokken_b', name: 'Meningokokken B', doses: [
    { label: 'D1', minDay: 90 }, { label: 'D2', minDay: 150 }, { label: 'D3', minDay: 390 },
  ] },
  { key: 'meningokokken_acwy', name: 'Meningokokken ACWY', doses: [
    { label: 'D1', minDay: 4015 },
  ] },
  { key: 'hpv', name: 'HPV', doses: [
    { label: 'D1', minDay: 3285 }, { label: 'D2', minDay: 3465 },
  ] },
  { key: 'influenza', name: 'Influenza', doses: [
    { label: 'D1', minDay: 183 }, { label: 'D2', minDay: 211 },
  ], recurringDays: 365 },
  { key: 'fsme', name: 'FSME (Zecken-Impfung)', doses: [
    { label: 'D1', minDay: 365 }, { label: 'D2', minDay: 410 }, { label: 'D3', minDay: 680 }, { label: 'A1', minDay: 2505 },
  ], recurringDays: 1095 },
];
export const VACCINE_SCHEDULE_MAX_AGE_DAYS = 6570;

function ageInDays(dob) {
  if (!dob) return null;
  return Math.floor((new Date() - new Date(dob + 'T00:00:00')) / 86400000);
}
function daysUntil(dateStr) {
  return Math.round((new Date(dateStr + 'T00:00:00') - new Date(new Date().toISOString().split('T')[0] + 'T00:00:00')) / 86400000);
}
function daysSince(dateStr) {
  const today = new Date().toISOString().split('T')[0];
  return Math.round((new Date(today + 'T00:00:00') - new Date(dateStr + 'T00:00:00')) / 86400000);
}

// impfungen: array of {vaccineKey, datum, nextDue} for ONE patient. Returns
// every due/overdue vaccination, most urgent first isn't guaranteed here.
export function dueVaccinationsForPatient(dob, impfungen) {
  const due = [];
  const list = impfungen || [];
  const explicitKeys = new Set();
  list.forEach((i) => {
    if (!i.nextDue) return;
    const d = daysUntil(i.nextDue);
    if (d <= 30) {
      explicitKeys.add(i.vaccineKey || i.vaccineName);
      due.push({ vaccine: i.vaccineName, status: d < 0 ? 'ueberfaellig' : 'faellig', detail: d < 0 ? `seit ${Math.abs(d)} Tag(en) überfällig` : (d === 0 ? 'heute fällig' : `in ${d} Tag(en) fällig`) });
    }
  });
  const ageD = ageInDays(dob);
  if (ageD !== null && ageD <= VACCINE_SCHEDULE_MAX_AGE_DAYS) {
    VACCINE_SCHEDULE.forEach((v) => {
      if (explicitKeys.has(v.key)) return;
      const given = list.filter((i) => i.vaccineKey === v.key);
      if (given.length < v.doses.length) {
        const nextDose = v.doses[given.length];
        if (ageD >= nextDose.minDay) {
          const overdueDays = ageD - nextDose.minDay;
          due.push({ vaccine: `${v.name} (${nextDose.label})`, status: overdueDays > 30 ? 'ueberfaellig' : 'faellig', detail: overdueDays > 30 ? `seit ${overdueDays} Tag(en) fällig` : 'fällig' });
        }
      } else if (v.recurringDays) {
        const lastGiven = given.slice().sort((a, b) => b.datum.localeCompare(a.datum))[0];
        if (lastGiven) {
          const sinceDays = daysSince(lastGiven.datum);
          if (sinceDays >= v.recurringDays - 30) {
            const overdueDays = sinceDays - v.recurringDays;
            due.push({ vaccine: `${v.name} (Auffrischung)`, status: overdueDays > 30 ? 'ueberfaellig' : 'faellig', detail: overdueDays > 30 ? `seit ${overdueDays} Tag(en) fällig` : 'fällig' });
          }
        }
      }
    });
  }
  return due;
}
