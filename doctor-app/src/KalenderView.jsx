import { useEffect, useMemo, useState } from 'react';
import {
  listTermineForDoctorInRange, startTerminVisit, completeTerminVisit, notifyNextWaitingPatient,
} from './lib/termineData';
import { getPatientById } from './lib/patientsData';
import { fetchPracticeSettings } from './lib/staffAuth';
import { colorForName } from './lib/avatarColor';
import { showToast } from './lib/toast';
import KarteiPanel from './KarteiPanel';

const DOW_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const DOW_MINI = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS_DE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function pad2(n) { return String(n).padStart(2, '0'); }
function toISODate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function todayStr() { return toISODate(new Date()); }
function parseDate(s) { return new Date(s + 'T00:00:00'); }

// The practice is closed weekends -- auto-following "today" clamps forward
// to Monday whenever today itself is Sat/Sun, same as doctor.html's own
// renderTagesuhr().
function clampToWeekday(dateStr) {
  const d = parseDate(dateStr);
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  else if (d.getDay() === 6) d.setDate(d.getDate() + 2);
  return toISODate(d);
}
// One real day at a time, skipping straight over weekends -- ported from
// vendor/kartei-tagesuhr.js's own tuShiftDay().
function shiftWorkDay(dateStr, delta) {
  const d = parseDate(dateStr);
  d.setDate(d.getDate() + delta);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + (delta >= 0 ? 1 : -1));
  return toISODate(d);
}
// Monday-Friday only -- the practice is closed weekends.
function workWeekDates(dateStr) {
  const d = parseDate(dateStr);
  const mondayOffset = (d.getDay() + 6) % 7;
  const monday = new Date(d);
  monday.setDate(d.getDate() - mondayOffset);
  const out = [];
  for (let i = 0; i < 5; i++) {
    const dd = new Date(monday);
    dd.setDate(monday.getDate() + i);
    out.push(toISODate(dd));
  }
  return out;
}
function shiftMonth(year, month, delta) {
  let m = month + delta;
  let y = year;
  if (m < 0) { m = 11; y -= 1; } else if (m > 11) { m = 0; y += 1; }
  return { year: y, month: m };
}
// 6-row grid padded with real adjacent-month day numbers -- same cell math
// as secretary-app's TermineView.jsx's own buildMonthGrid().
function buildMonthCells(year, month) {
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const cells = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, month, i - startOffset + 1);
    cells.push({ dateStr: toISODate(cellDate), dayNum: cellDate.getDate(), inMonth: cellDate.getMonth() === month });
  }
  return cells;
}
// Visit progress is entirely doctor-driven (Start/Fertig), never inferred
// from the clock -- same reasoning as vendor/kartei-tagesuhr.js's own
// tuVisitState().
function visitState(t) {
  if (t.completedAt) return 'done';
  if (t.startedAt) return 'now';
  return null;
}

function VisitControl({ t, onStart, onComplete }) {
  if (t.status === 'abgesagt') return <span className="tu-badge cancelled">Abgesagt</span>;
  const state = visitState(t);
  if (state === 'done') return <span className="tu-badge done">✓ Fertig</span>;
  if (state === 'now') {
    return (
      <button type="button" className="tu-visit-btn done" onClick={(e) => { e.stopPropagation(); onComplete(t); }}>
        ✓ Fertig
      </button>
    );
  }
  return (
    <button type="button" className="tu-visit-btn" onClick={(e) => { e.stopPropagation(); onStart(t); }}>
      ▶ Start
    </button>
  );
}

function ApptCard({ t, onOpenKartei, onStart, onComplete }) {
  const state = visitState(t);
  return (
    <div className={`tu-appt-card${state ? ' ' + state : ''}`} onClick={() => onOpenKartei(t)}>
      <div className="tu-appt-card-top">
        <div className="tu-appt-card-avatar" style={{ background: colorForName(t.patient) }}>{(t.patient || '?')[0]}</div>
        <div className="tu-appt-card-time">{t.time || ''}</div>
      </div>
      <div className={`tu-appt-card-name${t.status === 'abgesagt' ? ' strike' : ''}`}>{t.patient}</div>
      <div className="tu-appt-card-type">{t.art || ''}</div>
      <div className="tu-appt-card-foot"><VisitControl t={t} onStart={onStart} onComplete={onComplete} /></div>
    </div>
  );
}

function ApptRow({ t, onOpenKartei, onStart, onComplete }) {
  const state = visitState(t);
  const barClass = t.status === 'abgesagt' ? 'cancelled' : (t.status === 'bestaetigt' ? '' : 'pending');
  return (
    <div className={`tu-appt-row${state ? ' ' + state : ''}`} onClick={() => onOpenKartei(t)}>
      <div className="tu-appt-time">{t.time || ''}</div>
      <div className={`tu-appt-bar ${barClass}`} />
      <div className="tu-appt-info">
        <div className={`tu-appt-name${t.status === 'abgesagt' ? ' strike' : ''}`}>{t.patient}</div>
        <div className="tu-appt-type">{t.art || ''}</div>
      </div>
      <VisitControl t={t} onStart={onStart} onComplete={onComplete} />
    </div>
  );
}

// Phase 19 of the doctor.html -> React port: the real Tag/Woche/Monat
// Kalender, ported from vendor/kartei-tagesuhr.js's "Tagesuhr" (#tuHome).
// Its own tu-desktop-view/tu-mobile-view split (two parallel markup trees
// toggled by a CSS media query) is collapsed here into one layout that
// works at any width -- the day-strip + mini-calendar + card grid already
// read fine on a phone, so there is no real layout doctor-app needs to
// duplicate. The always-visible permanently-docked variant (windows-mode)
// is Phase 20, a separate, desktop-only concern. The row menu's one
// action ("Kartei öffnen") becomes "click the card/row" here -- a doctor's
// own calendar is read/navigation-oriented (the row menu never had
// Bestätigen/Verschieben/Absagen, those stay secretary-only), so there is
// no other click target competing for the same gesture.
export default function KalenderView({ profile }) {
  const [viewMode, setViewMode] = useState('tag');
  const [selectedDate, setSelectedDate] = useState(() => clampToWeekday(todayStr()));
  const [miniCal, setMiniCal] = useState(() => {
    const d = parseDate(clampToWeekday(todayStr()));
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [calMonth, setCalMonth] = useState(null);
  const [rangeTermine, setRangeTermine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chatEnabled, setChatEnabled] = useState(true);
  const [karteiPatient, setKarteiPatient] = useState(null);
  const [monthDayOpen, setMonthDayOpen] = useState(null);

  useEffect(() => {
    fetchPracticeSettings().then((p) => setChatEnabled(p ? p.chat_enabled !== false : true));
  }, []);

  useEffect(() => {
    const d = parseDate(selectedDate);
    setMiniCal((mc) => (mc.year !== d.getFullYear() || mc.month !== d.getMonth()) ? { year: d.getFullYear(), month: d.getMonth() } : mc);
  }, [selectedDate]);

  const effectiveCalMonth = useMemo(() => {
    if (calMonth) return calMonth;
    const d = parseDate(selectedDate);
    return { year: d.getFullYear(), month: d.getMonth() };
  }, [calMonth, selectedDate]);

  const range = useMemo(() => {
    if (viewMode === 'woche') {
      const week = workWeekDates(selectedDate);
      return { start: week[0], end: week[4] };
    }
    if (viewMode === 'monat') {
      const { year, month } = effectiveCalMonth;
      const first = new Date(year, month, 1);
      const startOffset = (first.getDay() + 6) % 7;
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
      const gridStart = new Date(year, month, 1 - startOffset);
      const gridEnd = new Date(gridStart);
      gridEnd.setDate(gridStart.getDate() + totalCells - 1);
      return { start: toISODate(gridStart), end: toISODate(gridEnd) };
    }
    return { start: selectedDate, end: selectedDate };
  }, [viewMode, selectedDate, effectiveCalMonth]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listTermineForDoctorInRange(profile.id, range.start, range.end).then((list) => {
      if (!cancelled) {
        setRangeTermine(list);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [profile.id, range.start, range.end]);

  const dayAppts = useMemo(
    () => rangeTermine.filter((t) => t.date === selectedDate).sort((a, b) => (a.time || '').localeCompare(b.time || '')),
    [rangeTermine, selectedDate],
  );
  const weekDates = useMemo(() => workWeekDates(selectedDate), [selectedDate]);
  const activeDateSet = useMemo(
    () => new Set(rangeTermine.filter((t) => t.status !== 'abgesagt').map((t) => t.date)),
    [rangeTermine],
  );

  async function handleStart(t) {
    const now = await startTerminVisit(t.id);
    if (!now) {
      showToast('Start fehlgeschlagen', 'error');
      return;
    }
    const updated = { ...t, startedAt: now };
    setRangeTermine((prev) => prev.map((x) => (x.id === t.id ? updated : x)));
    const sameDayOthers = rangeTermine.filter((x) => x.date === t.date);
    notifyNextWaitingPatient(updated, sameDayOthers, chatEnabled);
  }
  async function handleComplete(t) {
    const now = await completeTerminVisit(t.id);
    if (!now) {
      showToast('Fehlgeschlagen', 'error');
      return;
    }
    setRangeTermine((prev) => prev.map((x) => (x.id === t.id ? { ...x, completedAt: now } : x)));
  }
  async function handleOpenKartei(t) {
    if (!t.patientId) {
      showToast('Kein Patientenprofil verknüpft', 'error');
      return;
    }
    const p = await getPatientById(t.patientId);
    if (!p) {
      showToast('Patient nicht gefunden', 'error');
      return;
    }
    setKarteiPatient(p);
  }

  function goToday() {
    setCalMonth(null);
    setSelectedDate(clampToWeekday(todayStr()));
  }
  function shiftView(delta) {
    if (viewMode === 'woche') setSelectedDate((d) => shiftWorkDay(d, delta * 7));
    else if (viewMode === 'monat') setCalMonth(shiftMonth(effectiveCalMonth.year, effectiveCalMonth.month, delta));
    else setSelectedDate((d) => shiftWorkDay(d, delta));
  }
  function handleSetViewMode(mode) {
    setViewMode(mode);
    if (mode === 'monat') setCalMonth(null);
    else setMonthDayOpen(null);
  }
  function selectDate(dateStr) {
    setSelectedDate(dateStr);
  }
  function selectMonthDay(dateStr) {
    setSelectedDate(dateStr);
    setMonthDayOpen(dateStr);
  }

  const monthLabel = (() => {
    if (viewMode === 'woche') {
      const first = parseDate(weekDates[0]);
      const last = parseDate(weekDates[4]);
      return `${first.getDate()}.–${last.getDate()}. ${MONTHS_DE[last.getMonth()]} ${last.getFullYear()}`;
    }
    if (viewMode === 'monat') return `${MONTHS_DE[effectiveCalMonth.month]} ${effectiveCalMonth.year}`;
    const d = parseDate(selectedDate);
    return `${DOW_DE[d.getDay()]}, ${d.getDate()}. ${MONTHS_DE[d.getMonth()]} ${d.getFullYear()}`;
  })();

  const monthCells = useMemo(() => {
    if (viewMode !== 'monat') return [];
    const byDate = {};
    rangeTermine.forEach((t) => { (byDate[t.date] = byDate[t.date] || []).push(t); });
    const todayS = todayStr();
    return buildMonthCells(effectiveCalMonth.year, effectiveCalMonth.month).map((cell) => {
      const dayTermine = (byDate[cell.dateStr] || []).filter((t) => t.status !== 'abgesagt').sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      return { ...cell, dayTermine, isToday: cell.dateStr === todayS, isSelected: cell.dateStr === selectedDate };
    });
  }, [viewMode, effectiveCalMonth, selectedDate, rangeTermine]);

  const monthDayAppts = useMemo(() => {
    if (!monthDayOpen) return [];
    return rangeTermine.filter((t) => t.date === monthDayOpen).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  }, [monthDayOpen, rangeTermine]);

  const miniCalCells = useMemo(() => {
    const { year, month } = miniCal;
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayS = todayStr();
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = year + '-' + pad2(month + 1) + '-' + pad2(day);
      const dow = new Date(year, month, day).getDay();
      cells.push({ dateStr: ds, day, isWeekend: dow === 0 || dow === 6, isToday: ds === todayS, isSelected: ds === selectedDate });
    }
    return cells;
  }, [miniCal, selectedDate]);

  const activeDayAppts = dayAppts.filter((t) => t.status !== 'abgesagt');
  const inProgress = activeDayAppts.find((t) => visitState(t) === 'now');

  return (
    <div className="kalender-view">
    <div className="tu-widget tu-widget-wide">
      <div className="tu-widget-head">
        <div className="tu-widget-title">Kalender</div>
        <div className="tu-widget-sub">{profile?.fullName ? 'Praxis ' + profile.fullName : ''}</div>
      </div>

      <div className="tu-month-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="tu-week-arrow" onClick={() => shiftView(-1)}>‹</button>
          <button type="button" className="tu-today-btn" onClick={goToday}>Heute</button>
          <button type="button" className="tu-week-arrow" onClick={() => shiftView(1)}>›</button>
          <span className="tu-month-label">{monthLabel}</span>
        </div>
        <div className="tu-view-toggle">
          <button type="button" className={viewMode === 'tag' ? 'active' : ''} onClick={() => handleSetViewMode('tag')}>Tag</button>
          <button type="button" className={viewMode === 'woche' ? 'active' : ''} onClick={() => handleSetViewMode('woche')}>Woche</button>
          <button type="button" className={viewMode === 'monat' ? 'active' : ''} onClick={() => handleSetViewMode('monat')}>Monat</button>
        </div>
      </div>

      {viewMode !== 'monat' && (
        <div className="tu-day-strip">
          {weekDates.map((ds) => {
            const d = parseDate(ds);
            const active = ds === selectedDate;
            return (
              <div key={ds} className={`tu-day-pill${active ? ' active' : ''}`} onClick={() => selectDate(ds)}>
                <span className="dow">{DOW_DE[d.getDay()]}</span>
                <span className="dom">{d.getDate()}</span>
                {activeDateSet.has(ds) && <span className="dot" />}
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'tag' && (
        <>
          <div className="tu-summary">
            {!activeDayAppts.length && <span>Keine Termine an diesem Tag</span>}
            {!!activeDayAppts.length && (
              <>
                <span>{activeDayAppts.length} {activeDayAppts.length === 1 ? 'Termin' : 'Termine'} an diesem Tag</span>
                {inProgress && <span className="tu-summary-next">· Gerade bei: {inProgress.patient}</span>}
              </>
            )}
          </div>
          <div className="tu-day-layout">
            <div className="tu-mini-cal">
              <div className="tu-mc-head">
                <button type="button" className="tu-mc-arrow" onClick={() => setMiniCal((mc) => shiftMonth(mc.year, mc.month, -1))}>‹</button>
                <span>{MONTHS_DE[miniCal.month]} {miniCal.year}</span>
                <button type="button" className="tu-mc-arrow" onClick={() => setMiniCal((mc) => shiftMonth(mc.year, mc.month, 1))}>›</button>
              </div>
              <div className="tu-mc-dow">{DOW_MINI.map((d) => <div key={d}>{d}</div>)}</div>
              <div className="tu-mc-grid">
                {miniCalCells.map((cell, i) => (
                  cell === null
                    ? <div key={'e' + i} className="tu-mc-cell empty">.</div>
                    : (
                      <div
                        key={cell.dateStr}
                        className={`tu-mc-cell${cell.isWeekend ? ' weekend' : ''}${cell.isSelected ? ' selected' : ''}${cell.isToday ? ' today' : ''}`}
                        onClick={cell.isWeekend ? undefined : () => selectDate(cell.dateStr)}
                      >
                        {cell.day}
                      </div>
                    )
                ))}
              </div>
            </div>
            <div className="tu-timeline-col">
              <div className="tu-day-list-scroll">
                {loading && <div className="tu-empty">Lädt...</div>}
                {!loading && !dayAppts.length && <div className="tu-empty">Keine Termine an diesem Tag</div>}
                {!loading && !!dayAppts.length && (
                  <div className="tu-day-list">
                    {dayAppts.map((t) => (
                      <ApptCard key={t.id} t={t} onOpenKartei={handleOpenKartei} onStart={handleStart} onComplete={handleComplete} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {viewMode === 'woche' && (
        <div className="tu-week-grid">
          {weekDates.map((ds) => {
            const d = parseDate(ds);
            const isToday = ds === todayStr();
            const isSelected = ds === selectedDate;
            const colAppts = rangeTermine.filter((t) => t.date === ds).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
            return (
              <div key={ds} className="tu-week-col">
                <div className={`tu-week-col-head${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}`} onClick={() => selectDate(ds)}>
                  <div className="tu-week-col-dow">{DOW_DE[d.getDay()]}</div>
                  <div className="tu-week-col-dom">{d.getDate()}</div>
                </div>
                <div className="tu-week-col-list scrollbar">
                  {!colAppts.length && <div className="tu-empty">Keine Termine</div>}
                  {colAppts.map((t) => (
                    <ApptRow key={t.id} t={t} onOpenKartei={handleOpenKartei} onStart={handleStart} onComplete={handleComplete} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'monat' && (
        <div className="tu-month-grid-wrap">
          <div className="tu-cal-grid">
            {DOW_MINI.map((d) => <div key={d} className="tu-cal-dow">{d}</div>)}
            {monthCells.map((cell) => {
              const chips = cell.dayTermine.slice(0, 2);
              const more = cell.dayTermine.length > 2 ? cell.dayTermine.length - 2 : 0;
              return (
                <div
                  key={cell.dateStr}
                  className={`tu-cal-day${cell.inMonth ? '' : ' outside'}${cell.isToday ? ' today' : ''}${cell.isSelected ? ' selected' : ''}`}
                  onClick={() => selectMonthDay(cell.dateStr)}
                >
                  <div className="tu-cal-day-num">{cell.dayNum}</div>
                  {chips.map((t) => (
                    <div key={t.id} className={`tu-cal-day-chip${t.status === 'bestaetigt' ? ' confirmed' : ' pending'}`}>
                      {t.time} {(t.patient || '').split(' ')[0]}
                    </div>
                  ))}
                  {more > 0 && <div className="tu-cal-day-more">+{more} mehr</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {monthDayOpen && (
        <div className="modal-overlay" onClick={() => setMonthDayOpen(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="modal-title">{monthDayOpen === todayStr() ? 'Heute — ' : ''}{(() => { const d = parseDate(monthDayOpen); return d.getDate() + '. ' + MONTHS_DE[d.getMonth()] + ' ' + d.getFullYear(); })()}</div>
              <button type="button" className="modal-close" onClick={() => setMonthDayOpen(null)}>✕</button>
            </div>
            <div className="modal-body">
              {!monthDayAppts.length && <div className="tu-empty">Keine Termine an diesem Tag</div>}
              {!!monthDayAppts.length && (
                <div className="tu-day-list">
                  {monthDayAppts.map((t) => (
                    <ApptCard key={t.id} t={t} onOpenKartei={handleOpenKartei} onStart={handleStart} onComplete={handleComplete} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {karteiPatient && (
        <KarteiPanel
          patient={karteiPatient}
          onClose={() => setKarteiPatient(null)}
          onPatientUpdated={setKarteiPatient}
          doctorName={profile.fullName}
          doctorId={profile.id}
        />
      )}
    </div>
    </div>
  );
}
