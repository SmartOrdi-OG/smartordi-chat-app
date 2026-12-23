import { useEffect, useRef, useState } from 'react';
import {
  DOCUMENT_CATEGORIES, DOCUMENT_CATEGORY_LABEL, formatFileSize,
  getDocumentsForPatient, getPatientDocumentFile, deletePatientDocument,
  fileToBase64, triggerFileDownload, getPlanUploadMaxBytes, formatUploadMaxLabel,
} from './lib/documentsData';
import { uploadPatientDocument } from './lib/rezeptData';
import { showToast } from './lib/toast';

// Kartei "Dokumente" tab -- real, Supabase-backed patient_documents list +
// upload, ported from vendor/kartei-documents.js's own
// renderKarteiDocuments()/uploadKarteiDocument()/downloadKarteiDocument()/
// deleteKarteiDocument(). The Labor "quick note" (body_text, no file) path
// stays doctor-only read display here too, same as doctor.html itself.
function DocRow({ doc, onDownload, onDelete }) {
  const date = new Date(doc.created_at).toLocaleDateString('de-AT');
  if (doc.body_text) {
    return (
      <div className="k-impf-eintrag" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div className="k-impf-eintrag-title">{doc.title}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="k-impf-eintrag-sub">{DOCUMENT_CATEGORY_LABEL[doc.category] || doc.category} · {date}</span>
            <button type="button" onClick={() => onDelete(doc.id)} title="Löschen" className="k-dok-icon-btn k-dok-icon-danger">🗑</button>
          </div>
        </div>
        <div style={{ fontSize: 12, color: '#475569', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{doc.body_text}</div>
      </div>
    );
  }
  return (
    <div className="k-impf-eintrag">
      <div className="k-dok-icon">📄</div>
      <div className="k-impf-eintrag-main">
        <div className="k-impf-eintrag-title">{doc.title}</div>
        <div className="k-impf-eintrag-sub">{DOCUMENT_CATEGORY_LABEL[doc.category] || doc.category} · {date} · {formatFileSize(doc.size_bytes)}</div>
      </div>
      <button type="button" onClick={() => onDownload(doc.id)} className="k-dok-icon-btn k-dok-download-btn">⬇ PDF</button>
      <button type="button" onClick={() => onDelete(doc.id)} title="Löschen" className="k-dok-icon-btn k-dok-icon-danger">🗑</button>
    </div>
  );
}

export default function KarteiDokumente({ patient, doctorId }) {
  const [docs, setDocs] = useState(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('befund');
  const [uploading, setUploading] = useState(false);
  const [maxLabel, setMaxLabel] = useState('8 MB');
  const fileInputRef = useRef(null);

  function refresh() {
    getDocumentsForPatient(patient.id).then(setDocs);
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
    if (!window.confirm('Dieses Dokument wirklich löschen?')) return;
    try {
      await deletePatientDocument(docId);
      refresh();
    } catch {
      showToast('Löschen fehlgeschlagen', 'error');
    }
  }

  async function handleUpload() {
    const file = fileInputRef.current?.files[0];
    if (!file) { showToast('Bitte zuerst eine PDF-Datei auswählen', 'error'); return; }
    if (file.type !== 'application/pdf') { showToast('Nur PDF-Dateien sind erlaubt', 'error'); return; }
    const maxBytes = await getPlanUploadMaxBytes();
    if (file.size > maxBytes) { showToast('Datei ist zu groß (max. ' + formatUploadMaxLabel(maxBytes) + ')', 'error'); return; }
    const trimmedTitle = title.trim();
    if (!trimmedTitle) { showToast('Bitte einen Titel eingeben', 'error'); return; }
    setUploading(true);
    try {
      const base64Data = await fileToBase64(file);
      await uploadPatientDocument(patient.id, {
        category, title: trimmedTitle, filename: file.name, mimeType: file.type, sizeBytes: file.size, base64Data,
      }, doctorId || null);
      setTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('✓ Dokument hochgeladen');
      refresh();
    } catch {
      showToast('Hochladen fehlgeschlagen', 'error');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="k-impfung">
      {docs === null && <div className="k-impf-empty">Lädt...</div>}
      {docs !== null && docs.length === 0 && <div className="k-impf-empty">Noch keine Dokumente hochgeladen.</div>}
      {docs !== null && docs.map((d) => <DocRow key={d.id} doc={d} onDownload={handleDownload} onDelete={handleDelete} />)}

      <div className="k-form-card" style={{ marginTop: 14 }}>
        <div className="k-form-card-title">Dokument hochladen</div>
        <div className="k-form-row">
          <label className="k-form-label">Titel</label>
          <input className="k-form-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="z.B. Laborbefund 11.11.2026" />
        </div>
        <div className="k-form-row">
          <label className="k-form-label">Kategorie</label>
          <select className="k-form-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {DOCUMENT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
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
