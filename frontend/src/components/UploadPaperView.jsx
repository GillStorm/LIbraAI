import React, { useState, useEffect, useRef } from 'react';
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  ArrowRight,
  Sparkles
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import StatusBadge from './ui/StatusBadge';
import { AlertBanner } from './ui/StateFeedback';
import { uploadPaperWithProgress, getPaperDetail } from '../api';
import { formatPaperTitle, cleanKeywords } from '../utils/formatters';

export default function UploadPaperView({ setActiveTab, onOpenPaperDetail }) {
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [abstract, setAbstract] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [doi, setDoi] = useState('');
  const [accessLevel, setAccessLevel] = useState('PUBLIC');

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  // Post-upload processing tracker
  const [uploadedPaperId, setUploadedPaperId] = useState(null);
  const [processingStatus, setProcessingStatus] = useState(''); // 'PROCESSING' | 'COMPLETED' | 'FAILED'
  const [processedDetail, setProcessedDetail] = useState(null);

  const validateAndSelectFile = (selected) => {
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Unsupported file type. Only PDF documents (.pdf) are accepted.');
      setFile(null);
      return;
    }
    if (selected.size > 25 * 1024 * 1024) {
      setErrorMsg('File exceeds the 25 MB maximum upload size.');
      setFile(null);
      return;
    }
    setErrorMsg('');
    setFile(selected);
    if (!title.trim()) {
      const cleaned = formatPaperTitle(selected.name.replace(/\.pdf$/i, '')).display;
      setTitle(cleaned);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSelectFile(e.dataTransfer.files[0]);
    }
  };

  // Poll GET /papers/{id} while background PyMuPDF extraction & 384D embedding generation runs
  useEffect(() => {
    if (!uploadedPaperId || (processingStatus !== 'PROCESSING' && processingStatus !== 'PENDING')) {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const detail = await getPaperDetail(uploadedPaperId);
        if (cancelled) return;
        setProcessedDetail(detail);
        if (detail.processing_status === 'COMPLETED' || detail.processing_status === 'FAILED') {
          setProcessingStatus(detail.processing_status);
        }
      } catch {
        // Keep polling transiently if background commit is still running
      }
    };

    const timer = setInterval(poll, 2000);
    poll();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [uploadedPaperId, processingStatus]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setErrorMsg('Please select a PDF document to upload.');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setErrorMsg('');
    setUploadedPaperId(null);
    setProcessingStatus('');
    setProcessedDetail(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title.trim());
      if (abstract.trim()) formData.append('abstract', abstract.trim());
      formData.append('year', String(year));
      if (doi.trim()) formData.append('doi', doi.trim());
      formData.append('access_level', accessLevel);

      const res = await uploadPaperWithProgress(formData, (pct) => setUploadProgress(pct));
      setUploadedPaperId(res.paper_id);
      setProcessingStatus(res.status || 'PROCESSING');
      setFile(null);
      setTitle('');
      setAbstract('');
      setDoi('');
    } catch (err) {
      setErrorMsg(err.message || 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const { items: extractedKeywords } = processedDetail
    ? cleanKeywords(processedDetail.keywords)
    : { items: [] };

  return (
    <div style={{ maxWidth: '840px', margin: '0 auto' }}>
      <PageHeader
        eyebrow="Research Ingestion"
        title="Deposit Research Paper"
        subtitle="Upload a PDF publication for PyMuPDF text extraction, keyword indexing, and 384-dimensional semantic vector generation."
      />

      <AlertBanner type="error" message={errorMsg} onDismiss={() => setErrorMsg('')} />

      {/* Live Processing & Extracted Metadata Tracker */}
      {uploadedPaperId && (
        <section className="surface-card" style={{ marginBottom: '20px', borderColor: processingStatus === 'FAILED' ? 'var(--status-danger-border)' : 'var(--color-ai-border)' }}>
          <div className="section-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {processingStatus === 'COMPLETED' ? (
                <CheckCircle2 size={20} color="var(--status-success-text)" />
              ) : processingStatus === 'FAILED' ? (
                <AlertCircle size={20} color="var(--status-danger-text)" />
              ) : (
                <Loader2 size={20} className="spinner" color="var(--color-ai)" />
              )}
              <div>
                <h2 className="section-title">
                  {processingStatus === 'COMPLETED'
                    ? 'Document Indexed & Embedded'
                    : processingStatus === 'FAILED'
                    ? 'Background Processing Failed'
                    : 'Running PDF Extraction & Embedding Pipeline...'}
                </h2>
                <p className="section-subtitle">
                  Paper #{uploadedPaperId} · Checking background worker status automatically
                </p>
              </div>
            </div>
            <StatusBadge status={processingStatus || 'PROCESSING'} />
          </div>

          {processingStatus === 'FAILED' && processedDetail?.error_message && (
            <AlertBanner type="error" message={processedDetail.error_message} />
          )}

          {processingStatus === 'COMPLETED' && processedDetail && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
              <div>
                <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Indexed Title
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.96rem', marginTop: '2px' }}>
                  {formatPaperTitle(processedDetail.title).display}
                </div>
              </div>

              {processedDetail.nlp_summary && (
                <div style={{ padding: '10px 12px', background: 'var(--color-ai-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-ai-border)' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--color-ai)', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Sparkles size={13} />
                    Extracted PDF Text Preview
                  </div>
                  <p style={{ margin: 0, fontSize: '0.83rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    {processedDetail.nlp_summary.slice(0, 320)}
                    {processedDetail.nlp_summary.length > 320 ? '...' : ''}
                  </p>
                </div>
              )}

              {extractedKeywords.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                    Extracted Keywords
                  </div>
                  <div className="keyword-row">
                    {extractedKeywords.map((kw) => (
                      <span key={kw} className="keyword-tag">{kw}</span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '4px' }}>
                {onOpenPaperDetail && (
                  <button
                    type="button"
                    className="btn btn-ai btn-sm"
                    onClick={() => onOpenPaperDetail(uploadedPaperId)}
                  >
                    Open Paper Details
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setActiveTab('research')}
                >
                  View in Research Repository
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <form onSubmit={handleSubmit} className="surface-card">
        {/* Drag-and-drop file upload */}
        <div className="form-group">
          <label className="form-label">PDF Manuscript * (Maximum 25 MB)</label>
          <div
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            role="button"
            tabIndex={0}
            aria-label="Select or drop a PDF file"
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              style={{ display: 'none' }}
              onChange={(e) => validateAndSelectFile(e.target.files?.[0])}
            />

            {file ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <FileText size={26} color="var(--color-ai)" />
                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.94rem', color: 'var(--text-primary)' }}>{file.name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    PDF Document · {(file.size / (1024 * 1024)).toFixed(2)} MB
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFile(null);
                  }}
                  aria-label="Remove selected file"
                >
                  <X size={15} />
                  Remove
                </button>
              </div>
            ) : (
              <div>
                <Upload size={26} color="var(--color-primary)" style={{ marginBottom: '8px' }} />
                <div style={{ fontWeight: 600, fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                  Drag and drop a PDF file here, or click to browse
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Supported format: Adobe PDF (.pdf) up to 25 MB
                </div>
              </div>
            )}
          </div>
        </div>

        {uploading && (
          <div style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '5px' }}>
              <span>Uploading document to repository storage...</span>
              <span className="mono">{uploadProgress}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${uploadProgress}%` }} />
            </div>
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="paper-title-input">Publication Title *</label>
          <input
            id="paper-title-input"
            type="text"
            required
            className="form-control"
            placeholder="e.g. Attention Mechanisms in Deep Neural Networks"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className="form-grid-3">
          <div className="form-group">
            <label className="form-label" htmlFor="paper-year-input">Publication Year</label>
            <input
              id="paper-year-input"
              type="number"
              className="form-control"
              value={year}
              onChange={(e) => setYear(parseInt(e.target.value, 10) || new Date().getFullYear())}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="paper-doi-input">DOI (Optional)</label>
            <input
              id="paper-doi-input"
              type="text"
              className="form-control"
              placeholder="10.1145/3318464.3389700"
              value={doi}
              onChange={(e) => setDoi(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="paper-access-select">Access Level</label>
            <select
              id="paper-access-select"
              className="form-control"
              value={accessLevel}
              onChange={(e) => setAccessLevel(e.target.value)}
            >
              <option value="PUBLIC">PUBLIC (Open access)</option>
              <option value="CAMPUS_ONLY">CAMPUS_ONLY (Authenticated users)</option>
              <option value="RESTRICTED">RESTRICTED (Faculty &amp; Librarians)</option>
              <option value="METADATA_ONLY">METADATA_ONLY (Abstract only)</option>
            </select>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="paper-abstract-input">
            Abstract (Optional — leave blank if unavailable; PDF text will still be extracted)
          </label>
          <textarea
            id="paper-abstract-input"
            className="form-control"
            rows="4"
            placeholder="Paste the paper abstract or leave blank for automated PyMuPDF extraction..."
            value={abstract}
            onChange={(e) => setAbstract(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '8px' }}>
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={uploading || !file}
          >
            <Upload size={16} />
            {uploading ? `Uploading (${uploadProgress}%)...` : 'Deposit Paper & Start Indexing'}
          </button>
        </div>
      </form>
    </div>
  );
}
