import { useEffect, useRef, useState } from 'react';
import {
  DOCUMENT_CATEGORY_LABEL, formatFileSize,
  getDocumentsForPatient, getPatientDocumentFile, deletePatientDocument,
  fileToBase64, triggerFileDownload, getPlanUploadMaxBytes, formatUploadMaxLabel,
} from './lib/documentsData';
import { getLabResultsForPatient } from './lib/labResultsData';
import { uploadPatientDocument } from './lib/rezeptData';
import { showToast } from './lib/toast';

// Kartei "Labor" tab -- a category-filtered lens over the same real
// patient_documents table as Dokumente (category='befund'): a lab PDF
// uploaded here shows up in the patient's own Dokumente tab under Befunde
// too, and vice versa. Also shows patient_lab_results (structured values
// the Normdatensatz CSV import wrote, with no PDF attached), read-only.
// Ported from vendor/kartei-labor.js's own renderKarteiLabor()/
// saveKarteiLaborNote()/uploadKarteiLaborDoc().
function LaborResultsBox({ results }) {
  return (
    <div className="k-labor-results-box">
      <div className="k-labor-results-title">Importierte Laborwerte</div>
      {results.map((r) => {
        const date = new Date(r.datum).toLocaleDateString('de-AT');
        const value = r.wert !== null && r.wert !== undefined ? String(r.wert) : (r.ergebnis_text || '—');
        return (
          <div key={r.id} className="k-labor-results-row">
            <div className="k-labor-results-label">{r.bezeichnung}{r.gruppe ? <span className="k-labor-results-gruppe"> ({r.gruppe})</span> : null}</div>
            <div className="k-labor-results-value"><span>{value}</span><span className="k-labor-results-date">{date}</span></div>
          </div>
        );
      })}
    </div>
  );
}

function DocRow({ doc, onDownload, onDelete }) {
  const date = new Date(doc.created_at).toLocaleDateString('de-AT');
  if (doc.body_text) {
    return (
      <div className="k-impf-eintrag" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div className="k-impf-eintrag-title">{doc.title}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="k-impf-eintrag-sub">{date}</span>
            <button type="button" onClick={() => onDelete(doc.id)} title="Löschen" className="k-dok-icon-btn k-dok-icon-danger">🗑</button>
          </div>
        </div>
        <div style={{ fontSize: 12, color: '#475569', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{doc.body_text}</div>
      </div>
    );
  }
  return (
    <div className="k-impf-eintrag">
      <div className="k-dok-icon" style={{ background: '#fef2f2' }}>📄</div>
      <div className="k-impf-eintrag-main">
        <div className="k-impf-eintrag-title">{doc.title}</div>
        <div className="k-impf-eintrag-sub">{date} · {formatFileSize(doc.size_bytes)}</div>
      </div>
      <button type="button" onClick={() => onDownload(doc.id)} className="k-dok-icon-btn k-dok-download-btn">⬇ PDF</button>
      <button type="button" onClick={() => onDelete(doc.id)} title="Löschen" className="k-dok-icon-btn k-dok-icon-danger">🗑</button>
    </div>
  );
}

const EMPTY_NOTE = { titel: '', text: '' };
const EMPTY_UPLOAD = { titel: '' };

export default function KarteiLabor({ patient, doctorId }) {
  const [docs, setDocs] = useState(null);
  const [results, setResults] = useState([]);
  const [note, setNote] = useState(EMPTY_NOTE);
  const [savingNote, setSavingNote] = useState(false);
  const [uploadTitel, setUploadTitel] = useState(EMPTY_UPLOAD.titel);
  const [uploading, setUploading] = useState(false);
  const [maxLabel, setMaxLabel] = useState('8 MB');
  const fileInputRef = useRef(null);

  function refresh() {
    Promise.all([
      getDocumentsForPatient(patient.id).then((d) => d.filter((x) => x.category === 'befund')),
      getLabResultsForPatient(patient.id),
    ]).then(([d, r]) => { setDocs(d); setResults(r); });
  }
  useEffect(() => {
    setDocs(null);
    refresh();
    getPlanUploadMaxBytes().then((bytes) => setMaxLabel(formatUploadMaxLabel(bytes)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient.id]);

  async function handleDownload(docId) {
    const file = await getPatientDocumentFile(docId);
    if (!file) { showToast('Datei konnte nicht geladen werden', 'error'); return; }
    await triggerFileDownload(file.filename, file.mimeType, file.base64);
  }

  async function handleDelete(docId) {
    if (!window.confirm('Diesen Befund wirklich löschen?')) return;
    try {
      await deletePatientDocument(docId);
      refresh();
    } catch {
      showToast('Löschen fehlgeschlagen', 'error');
    }
  }

  async function handleSaveNote() {
    const titel = note.titel.trim();
    if (!titel) { showToast('Bitte einen Titel eingeben.', 'error'); return; }
    const text = note.text.trim();
    if (!text) { showToast('Bitte ein Ergebnis eingeben.', 'error'); return; }
    setSavingNote(true);
    try {
      await uploadPatientDocument(patient.id, { category: 'befund', title: titel, bodyText: text }, doctorId || null);
      setNote(EMPTY_NOTE);
      showToast('✓ Notiz gespeichert');
      refresh();
    } catch {
      showToast('Speichern fehlgeschlagen', 'error');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleUpload() {
    const file = fileInputRef.current?.files[0];
    if (!file) { showToast('Bitte zuerst eine PDF-Datei auswählen.', 'error'); return; }
    if (file.type !== 'application/pdf') { showToast('Nur PDF-Dateien sind erlaubt.', 'error'); return; }
    const maxBytes = await getPlanUploadMaxBytes();
    if (file.size > maxBytes) { showToast('Datei ist zu groß (max. ' + formatUploadMaxLabel(maxBytes) + ').', 'error'); return; }
    const titel = uploadTitel.trim();
    if (!titel) { showToast('Bitte einen Titel eingeben.', 'error'); return; }
    setUploading(true);
    try {
      const base64Data = await fileToBase64(file);
      await uploadPatientDocument(patient.id, {
        category: 'befund', title: titel, filename: file.name, mimeType: file.type, sizeBytes: file.size, base64Data,
      }, doctorId || null);
      setUploadTitel('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('✓ Befund hochgeladen');
      refresh();
    } catch {
      showToast('Hochladen fehlgeschlagen', 'error');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="k-impfung">
      {results.length > 0 && <LaborResultsBox results={results} />}
      {docs === null && <div className="k-impf-empty">Lädt...</div>}
      {docs !== null && docs.length === 0 && results.length === 0 && <div className="k-impf-empty">Noch keine Befunde hochgeladen.</div>}
      {docs !== null && docs.map((d) => <DocRow key={d.id} doc={d} onDownload={handleDownload} onDelete={handleDelete} />)}

      <div className="k-form-card" style={{ marginTop: 14 }}>
        <div className="k-form-card-title">Schnellnotiz (ohne PDF)</div>
        <div className="k-form-row">
          <label className="k-form-label">Titel</label>
          <input className="k-form-input" value={note.titel} onChange={(e) => setNote({ ...note, titel: e.target.value })} placeholder="z.B. Harnstreifen-Test" />
        </div>
        <div className="k-form-row">
          <label className="k-form-label">Ergebnis</label>
          <textarea className="k-form-input" rows={2} value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} placeholder="z.B. unauffällig" />
        </div>
        <button className="k-form-save" type="button" disabled={savingNote} onClick={handleSaveNote}>
          {savingNote ? 'Wird gespeichert...' : 'Notiz speichern'}
        </button>
      </div>

      <div className="k-form-card" style={{ marginTop: 14 }}>
        <div className="k-form-card-title">Befund hochladen</div>
        <div className="k-form-row">
          <label className="k-form-label">Titel</label>
          <input className="k-form-input" value={uploadTitel} onChange={(e) => setUploadTitel(e.target.value)} placeholder="z.B. Laborbefund 11.11.2026" />
        </div>
        <div className="k-form-row">
          <label className="k-form-label">PDF-Datei (max. {maxLabel})</label>
          <input ref={fileInputRef} type="file" className="k-form-input" accept=".pdf,application/pdf" />
        </div>
        <button className="k-form-save" type="button" disabled={uploading} onClick={handleUpload}>
          {uploading ? 'Wird hochgeladen...' : 'Hochladen'}
        </button>
      </div>
    </div>
  );
}
