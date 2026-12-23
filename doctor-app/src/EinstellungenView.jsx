import { useEffect, useRef, useState } from 'react';
import { fetchPracticeSettings, updatePracticeField } from './lib/staffAuth';
import { showToast } from './lib/toast';
import { ensureLabEmailToken, labInboundEmailAddress } from './lib/labEmail';
import { PLAN_FEATURES, getPlanKey, hasActiveStripeSubscription } from './lib/plans';
import { invokeBillingFunction } from './lib/billing';
import { countDistinctPatientsWithCompletedVisitSince } from './lib/termineData';
import { listTeamMembers } from './lib/teamData';
import { saveStaffSignature, fileToDataUrl, removeStempelBackground } from './lib/signatureData';
import StaffInviteModal from './StaffInviteModal';

function PraxisField({ label, value, onCommit, readOnly }) {
  const [draft, setDraft] = useState(value || '');
  useEffect(() => { setDraft(value || ''); }, [value]);
  return (
    <div>
      <label className="form-label">{label}</label>
      <input
        className="form-input"
        value={draft}
        readOnly={readOnly}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { if (!readOnly && draft !== (value || '')) onCommit(draft); }}
        style={readOnly ? { background: '#f8fafc', color: 'var(--text-2)' } : undefined}
      />
    </div>
  );
}

function InfoToggle({ open, onToggle }) {
  return (
    <button type="button" className={`settings-info-toggle${open ? ' is-open' : ''}`} onClick={onToggle} aria-label="Mehr erfahren">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
    </button>
  );
}

function isCanvasBlank(canvas) {
  const blank = document.createElement('canvas');
  blank.width = canvas.width;
  blank.height = canvas.height;
  return canvas.toDataURL('image/png') === blank.toDataURL('image/png');
}

// Mirrors vendor/kartei-signature.js's initSigCanvas()/clearSig()/saveSig()
// -- a hand-drawn signature (mouse or touch), same scale-corrected
// coordinate mapping (the canvas's own backing resolution vs. its
// displayed CSS size can differ).
function SignatureCanvas({ onSave, saving }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let drawing = false;
    let last = { x: 0, y: 0 };

    function getPos(e) {
      const r = canvas.getBoundingClientRect();
      const scaleX = canvas.width / r.width;
      const scaleY = canvas.height / r.height;
      const src = e.touches ? e.touches[0] : e;
      return { x: (src.clientX - r.left) * scaleX, y: (src.clientY - r.top) * scaleY };
    }
    function start(e) { e.preventDefault(); drawing = true; last = getPos(e); }
    function draw(e) {
      e.preventDefault();
      if (!drawing) return;
      const p = getPos(e);
      ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      last = p;
    }
    function stop() { drawing = false; }

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stop);
    canvas.addEventListener('mouseleave', stop);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', draw, { passive: false });
    canvas.addEventListener('touchend', stop);
    return () => {
      canvas.removeEventListener('mousedown', start);
      canvas.removeEventListener('mousemove', draw);
      canvas.removeEventListener('mouseup', stop);
      canvas.removeEventListener('mouseleave', stop);
      canvas.removeEventListener('touchstart', start);
      canvas.removeEventListener('touchmove', draw);
      canvas.removeEventListener('touchend', stop);
    };
  }, []);

  function clear() {
    const canvas = canvasRef.current;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  }

  function handleSave() {
    const canvas = canvasRef.current;
    if (isCanvasBlank(canvas)) { showToast('Bitte zuerst unterschreiben', 'error'); return; }
    onSave(canvas.toDataURL('image/png'), clear);
  }

  return (
    <div>
      <canvas ref={canvasRef} width={300} height={120} style={{ width: '100%', maxWidth: 300, height: 120, background: 'white', border: '1.5px solid var(--border)', borderRadius: 9, touchAction: 'none', cursor: 'crosshair' }} />
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" className="btn-secondary" onClick={clear}>Löschen</button>
        <button type="button" className="btn-primary" disabled={saving} onClick={handleSave}>{saving ? 'Speichert...' : 'Unterschrift speichern'}</button>
      </div>
    </div>
  );
}

// Phase 25 of the doctor.html -> React port: "Unterschrift & Stempel"
// (vendor/kartei-signature.js), the last piece needed for Rezept/Atteste/
// Überweisung PDFs to carry a real stamp+signature -- getRezeptDoctorInfo()
// and the Atteste/Überweisung equivalents already read stempel_data_url/
// sig_data_url from staff_profiles, they've just always come back empty
// until this upload UI existed.
function SignatureStampCard({ profile }) {
  const [sigUrl, setSigUrl] = useState(profile.sigDataUrl || '');
  const [stempelUrl, setStempelUrl] = useState(profile.stempelDataUrl || '');
  const [savingSig, setSavingSig] = useState(false);
  const [savingStempel, setSavingStempel] = useState(false);
  const sigFileRef = useRef(null);
  const stempelFileRef = useRef(null);

  async function persistSig(dataUrl, afterSuccess) {
    setSavingSig(true);
    try {
      await saveStaffSignature(profile.id, { sig_data_url: dataUrl });
      setSigUrl(dataUrl || '');
      showToast(dataUrl ? '✓ Unterschrift gespeichert' : 'Unterschrift entfernt');
      if (afterSuccess) afterSuccess();
    } catch {
      showToast('Speichern fehlgeschlagen — bleibt nur für diese Sitzung aktiv', 'error');
    } finally {
      setSavingSig(false);
    }
  }

  async function handleSigFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    persistSig(dataUrl);
  }

  async function handleStempelFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    setSavingStempel(true);
    try {
      const raw = await fileToDataUrl(file);
      const cleaned = await removeStempelBackground(raw);
      await saveStaffSignature(profile.id, { stempel_data_url: cleaned });
      setStempelUrl(cleaned);
      showToast('✓ Stempel hochgeladen — Hintergrund automatisch entfernt');
    } catch {
      showToast('Speichern fehlgeschlagen — bleibt nur für diese Sitzung aktiv', 'error');
    } finally {
      setSavingStempel(false);
      if (stempelFileRef.current) stempelFileRef.current.value = '';
    }
  }

  async function deleteStempel() {
    setSavingStempel(true);
    try {
      await saveStaffSignature(profile.id, { stempel_data_url: null });
      setStempelUrl('');
      showToast('Stempel entfernt');
    } catch {
      showToast('Löschen fehlgeschlagen', 'error');
    } finally {
      setSavingStempel(false);
    }
  }

  return (
    <div className="dash-card" style={{ marginBottom: 20, maxWidth: 920 }}>
      <div className="dash-card-header">
        <span>Unterschrift &amp; Stempel</span> <span style={{ fontSize: 13, color: 'var(--text-2)', fontWeight: 400 }}>— werden auf Rezept-/Atteste-/Überweisungs-PDFs gedruckt</span>
      </div>
      <div className="dash-card-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div>
          <div className="form-label">Unterschrift</div>
          {sigUrl ? (
            <div>
              <img src={sigUrl} alt="Unterschrift" style={{ maxHeight: 80, maxWidth: '100%', display: 'block', background: 'white', border: '1px solid var(--border)', borderRadius: 9, padding: 8 }} />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn-secondary" disabled={savingSig} onClick={() => persistSig(null)}>Entfernen</button>
              </div>
            </div>
          ) : (
            <SignatureCanvas onSave={persistSig} saving={savingSig} />
          )}
          <div style={{ marginTop: 10 }}>
            <label className="form-label" style={{ fontWeight: 400 }}>oder als Bilddatei hochladen</label>
            <input ref={sigFileRef} type="file" accept="image/*" className="form-input" onChange={handleSigFile} disabled={savingSig} />
          </div>
        </div>
        <div>
          <div className="form-label">Stempel</div>
          {stempelUrl ? (
            <div>
              <img src={stempelUrl} alt="Stempel" style={{ maxHeight: 80, maxWidth: '100%', display: 'block', background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 9, padding: 8 }} />
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="btn-secondary" disabled={savingStempel} onClick={deleteStempel}>Entfernen</button>
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--text-2)', marginBottom: 8 }}>Kein Stempel hinterlegt. Am besten ein Foto des Praxisstempels auf weißem Papier — der Hintergrund wird automatisch entfernt.</div>
          )}
          <div style={{ marginTop: stempelUrl ? 10 : 0 }}>
            <input ref={stempelFileRef} type="file" accept="image/*" className="form-input" onChange={handleStempelFile} disabled={savingStempel} />
          </div>
        </div>
      </div>
    </div>
  );
}

function PlanChangeModal({ plan, practice, onClose, onRedirected }) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const p = PLAN_FEATURES[plan];

  async function confirm() {
    setSubmitting(true);
    setError('');
    const fnName = hasActiveStripeSubscription(practice) ? 'create-billing-portal-session' : 'create-checkout-session';
    const result = await invokeBillingFunction(fnName, { plan, returnUrl: window.location.origin + window.location.pathname });
    if (result.error) {
      setError(result.error);
      setSubmitting(false);
      return;
    }
    onRedirected();
    window.location.href = result.url;
  }

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <div className="modal-title">Paket wechseln</div>
          <button className="modal-close" type="button" onClick={onClose}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
          </button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 14, color: 'var(--text-2)' }}>Neues Paket: <strong style={{ color: 'var(--text-1)' }}>{p.label} ({p.price}/{p.billingPeriod})</strong></div>
          {error && <div style={{ marginTop: 12, fontSize: 13, color: '#b91c1c' }}>{error}</div>}
        </div>
        <div className="modal-footer">
          <button className="btn-secondary" type="button" onClick={onClose} disabled={submitting}>Abbrechen</button>
          <button className="btn-primary" type="button" onClick={confirm} disabled={submitting}>{submitting ? 'Wird weitergeleitet...' : 'Weiter zu Stripe'}</button>
        </div>
      </div>
    </div>
  );
}

// Phase 6 of the doctor.html -> React port added Praxisprofil; Phase 21
// (this change) adds the five sections deferred since then: Praxis-Chat,
// Labor-E-Mail, e-card/ELGA-Pflicht info, Ihr Paket (real Stripe billing --
// supabase/functions/create-checkout-session/create-billing-portal-session,
// no client-side "just set the plan" path) and Team (staff roster + invite
// link/QR, same shape as secretary-app's own patient invite).
export default function EinstellungenView({ profile }) {
  const [practice, setPractice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [labEmail, setLabEmail] = useState(null);
  const [elgaCount, setElgaCount] = useState(null);
  const [openInfo, setOpenInfo] = useState(null);
  const [team, setTeam] = useState([]);
  const [inviteRole, setInviteRole] = useState(null);
  const [planChange, setPlanChange] = useState(null);

  useEffect(() => {
    fetchPracticeSettings().then((p) => {
      setPractice(p);
      setLoading(false);
    });
    countDistinctPatientsWithCompletedVisitSince(365).then(setElgaCount);
  }, []);

  useEffect(() => {
    if (profile.isAdmin) listTeamMembers().then(setTeam);
  }, [profile.isAdmin]);

  useEffect(() => {
    if (!practice) return;
    let cancelled = false;
    ensureLabEmailToken(practice, (field, value) => saveField(field, value)).then((token) => {
      if (!cancelled) setLabEmail(token ? labInboundEmailAddress(token) : 'Fehler beim Erstellen');
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [practice?.id]);

  async function saveField(field, value) {
    if (!practice) return;
    try {
      await updatePracticeField(practice.id, field, value);
      setPractice((p) => ({ ...p, [field]: value }));
      return true;
    } catch (e) {
      showToast('Speichern fehlgeschlagen', 'error');
      throw e;
    }
  }

  async function saveFieldWithToast(field, value) {
    try {
      await saveField(field, value);
      showToast('Gespeichert', 'success');
    } catch { /* already toasted in saveField */ }
  }

  function copy(text) {
    navigator.clipboard.writeText(text).then(() => showToast('Adresse kopiert')).catch(() => showToast('Kopieren fehlgeschlagen', 'error'));
  }

  async function manageBilling() {
    const result = await invokeBillingFunction('create-billing-portal-session', { returnUrl: window.location.origin + window.location.pathname });
    if (result.error) { showToast('Öffnen der Zahlungsverwaltung fehlgeschlagen (' + result.error + ')', 'error'); return; }
    window.location.href = result.url;
  }

  const currentPlan = practice ? getPlanKey(practice) : 'standard';
  const payment = practice?.payment_method;
  const paymentLine = payment
    ? (payment.method === 'card' ? (payment.brand ? payment.brand.charAt(0).toUpperCase() + payment.brand.slice(1) : 'Kreditkarte') + ' •••• ' + payment.last4 : 'SEPA-Lastschrift •••• ' + payment.last4)
    : 'Keine Zahlungsmethode hinterlegt';

  return (
    <div className="dashboard scrollbar" style={{ padding: 28 }}>
      <div className="dash-header" style={{ marginBottom: 24, background: 'none', padding: 0 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text-1)' }}>Einstellungen</div>
          <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>Praxisprofil · Chat · Labor-E-Mail · Paket · Team</div>
        </div>
      </div>

      <div className="dash-card" style={{ marginBottom: 20, maxWidth: 920 }}>
        <div className="dash-card-header">Praxisprofil</div>
        <div className="dash-card-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          {loading && <div className="empty-placeholder">Lädt...</div>}
          {!loading && (
            <>
              <PraxisField label="Name der Praxis" value={practice && practice.name} onCommit={(v) => saveFieldWithToast('name', v)} />
              <PraxisField label="Name des Arztes/der Ärztin" value={profile.fullName} readOnly />
              <PraxisField label="Fachrichtung" value={profile.fach} readOnly />
              <PraxisField label="Adresse der Ordination" value={practice && practice.adresse} onCommit={(v) => saveFieldWithToast('adresse', v)} />
              <PraxisField label="Telefon" value={practice && practice.tel} onCommit={(v) => saveFieldWithToast('tel', v)} />
            </>
          )}
        </div>
      </div>

      <SignatureStampCard profile={profile} />

      <div className="dash-card" style={{ marginBottom: 20, maxWidth: 920 }}>
        <div className="dash-card-header">
          <span>Praxis-Chat</span>
          <InfoToggle open={openInfo === 'chat'} onToggle={() => setOpenInfo((o) => (o === 'chat' ? null : 'chat'))} />
        </div>
        <div className="dash-card-body">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 600, color: 'var(--text-1)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={practice ? practice.chat_enabled !== false : true}
              onChange={(e) => saveFieldWithToast('chat_enabled', e.target.checked)}
              disabled={!practice}
            />
            Chat aktivieren
          </label>
          <div className={`settings-detail-panel${openInfo === 'chat' ? ' is-open' : ''}`}>Wenn deaktiviert, sehen Patient:innen "Chat derzeit nicht verfügbar" und niemand in der Praxis (auch Sekretär:innen) kann darüber Nachrichten senden.</div>
        </div>
      </div>

      <div className="dash-card" style={{ marginBottom: 20, maxWidth: 920 }}>
        <div className="dash-card-header">
          <span>Labor-E-Mail</span>
          <InfoToggle open={openInfo === 'labor'} onToggle={() => setOpenInfo((o) => (o === 'labor' ? null : 'labor'))} />
        </div>
        <div className="dash-card-body">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input type="text" readOnly value={labEmail || 'Wird erstellt…'} className="form-input" style={{ flex: 1, minWidth: 220 }} />
            <button type="button" className="btn-secondary" onClick={() => copy(labEmail)} disabled={!labEmail}>Kopieren</button>
          </div>
          <div className={`settings-detail-panel${openInfo === 'labor' ? ' is-open' : ''}`}>Eine feste Adresse für Ihre Praxis, die Labore statt einer persönlichen E-Mail verwenden können. Geben Sie diese Adresse Ihrem Labor (oder richten Sie eine Weiterleitung darauf ein) — Ergebnisse, die dort ankommen, erscheinen automatisch im Dashboard unter „Eingehende Laborergebnisse" zur Zuordnung.</div>
        </div>
      </div>

      <div className="dash-card" style={{ marginBottom: 20, maxWidth: 920 }}>
        <div className="dash-card-header">
          <span>e-card/ELGA-Pflicht für Wahlärzt/innen</span>
          <InfoToggle open={openInfo === 'elga'} onToggle={() => setOpenInfo((o) => (o === 'elga' ? null : 'elga'))} />
        </div>
        <div className="dash-card-body">
          <div style={{ fontSize: 13.5, color: 'var(--text-2)', marginBottom: 12, lineHeight: 1.5 }}>Gesetzliche Information, kein Smartordi-Feature — Wahlärzt/innen sind seit 1.7.2026 zur Datenübermittlung ans e-Wahlpartner-Portal verpflichtet.</div>
          <a href="https://www.gesundheit.gv.at/e-card" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginBottom: 14, color: 'var(--primary)', fontWeight: 700, fontSize: 14.5 }}>→ Zum e-card-Portal (gesundheit.gv.at)</a>
          <div style={{ background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-2)', textTransform: 'uppercase', marginBottom: 4 }}>Behandelte Patient/innen (letzte 12 Monate)</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-1)' }}>{elgaCount === null ? '–' : elgaCount}</div>
            <div style={{ fontSize: 13, color: 'var(--text-3)', marginTop: 2 }}>Nur ein grober Anhaltspunkt für die ~300/Jahr-Verhältnismäßigkeits-Ausnahme — bitte im Zweifel rechtlich prüfen lassen, kein rechtsverbindlicher Nachweis.</div>
          </div>
          <div className={`settings-detail-panel${openInfo === 'elga' ? ' is-open' : ''}`}>Seit 1.7.2026 sind Wahlärzt/innen gesetzlich verpflichtet, Diagnose-/Leistungsdaten über das e-Wahlpartner-Webportal zu übermitteln — unabhängig von der genutzten Praxissoftware. Smartordi selbst hat (und braucht) keine ELGA-Anbindung; nutzen Sie einfach das offizielle Portal parallel zu Smartordi.</div>
        </div>
      </div>

      <div className="dash-card" style={{ marginBottom: 20, maxWidth: 920 }}>
        <div className="dash-card-header">
          <span>Ihr Paket</span> <span style={{ fontSize: 13, color: 'var(--text-2)', fontWeight: 400 }}>— gewählt bei der Registrierung, hier jederzeit änderbar</span>
        </div>
        <div className="dash-card-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          {Object.keys(PLAN_FEATURES).map((key) => {
            const p = PLAN_FEATURES[key];
            const active = key === currentPlan;
            return (
              <button key={key} type="button" className={`plan-card${active ? ' active' : ''}`} onClick={() => { if (!active) setPlanChange(key); else showToast('Dieses Paket ist bereits aktiv.'); }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>{p.label}{active && <span style={{ color: 'var(--primary)' }}> Aktiv</span>}</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--primary)', margin: '4px 0 6px' }}>{p.price}<span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-2)' }}>/{p.billingPeriod}</span></div>
                {p.bullets.map((b) => <div key={b} className="plan-card-bullet">✓ {b}</div>)}
              </button>
            );
          })}
          <div style={{ gridColumn: '1/-1', fontSize: 14, color: 'var(--text-2)', marginTop: 2 }}>Zahlungsmethode: <strong style={{ color: 'var(--text-1)' }}>{paymentLine}</strong></div>
          {practice?.stripe_customer_id && (
            <button type="button" className="btn-secondary" style={{ gridColumn: '1/-1', justifySelf: 'start', marginTop: 6 }} onClick={manageBilling}>Zahlungsmethode verwalten</button>
          )}
        </div>
      </div>

      {profile.isAdmin && (
        <div className="dash-card" style={{ marginBottom: 20, maxWidth: 920 }}>
          <div className="dash-card-header">
            <span>Team</span> <span style={{ fontSize: 13, color: 'var(--text-2)', fontWeight: 400 }}>— Ärzte &amp; Sekretär/innen, unbegrenzt in jedem Paket</span>
          </div>
          <div className="dash-card-body">
            <div style={{ marginBottom: 14 }}>
              {team.map((m) => (
                <div key={m.id} className="team-member-row">
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>
                      {m.fullName}{m.isAdmin && <span className="team-admin-badge">Admin</span>}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-2)' }}>{m.role === 'arzt' ? ('Arzt/Ärztin' + (m.fach ? ' · ' + m.fach : '')) : 'Sekretär/in'} · {m.email}</div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={() => setInviteRole('arzt')}>+ Arzt/Ärztin einladen</button>
              <button type="button" className="btn-secondary" onClick={() => setInviteRole('sekretaerin')}>+ Sekretär/in einladen</button>
            </div>
          </div>
        </div>
      )}

      {inviteRole && (
        <StaffInviteModal role={inviteRole} invitedById={profile.id} onClose={() => setInviteRole(null)} />
      )}
      {planChange && (
        <PlanChangeModal plan={planChange} practice={practice} onClose={() => setPlanChange(null)} onRedirected={() => setPlanChange(null)} />
      )}
    </div>
  );
}
