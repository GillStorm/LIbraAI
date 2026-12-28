import React, { useState, useEffect } from 'react';
import { Bookmark, ExternalLink, Sparkles, FileText, Info } from 'lucide-react';
import Modal from './ui/Modal';
import StatusBadge from './ui/StatusBadge';
import { LoadingState, AlertBanner } from './ui/StateFeedback';
import { accessPaperDocument, getDomainsForPaper } from '../api';
import {
  formatPaperTitle,
  analyzePaperAbstract,
  cleanKeywords,
  getPaperMetadataInfo,
  formatAuthorList
} from '../utils/formatters';

export default function PaperDetailModal({
  paper,
  loading = false,
  user,
  isSaved = false,
  onClose,
  onSelectPaper,
  onToggleSave,
  onOpenAuth
}) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [domainsByPaper, setDomainsByPaper] = useState({ paperId: null, items: [] });

  useEffect(() => {
    let cancelled = false;
    if (!paper?.id) return;
    getDomainsForPaper(paper.id)
      .then((res) => { if (!cancelled) setDomainsByPaper({ paperId: paper.id, items: res || [] }); })
      .catch(() => { if (!cancelled) setDomainsByPaper({ paperId: paper.id, items: [] }); });
    return () => { cancelled = true; };
  }, [paper?.id]);
  const domains = paper?.id && domainsByPaper.paperId === paper.id ? domainsByPaper.items : [];

  const isOpen = Boolean(paper) || loading;
  const titleInfo = paper ? formatPaperTitle(paper.title) : null;
  const absInfo = paper ? analyzePaperAbstract(paper) : null;
  const metaInfo = paper ? getPaperMetadataInfo(paper) : null;
  const { items: keywords } = paper ? cleanKeywords(paper.keywords) : { items: [] };
  const { items: extractedTopics } = paper ? cleanKeywords(paper.extracted_topics) : { items: [] };

  const handleAccessPdf = async () => {
    if (!paper) return;
    setDownloadError('');

    const level = (paper.access_level || 'PUBLIC').toUpperCase();
    if (level === 'CAMPUS_ONLY' && !user) {
      onOpenAuth();
      return;
    }

    setDownloading(true);
    try {
      await accessPaperDocument(paper);
    } catch (err) {
      setDownloadError(err.message || 'Unable to access document PDF.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={titleInfo ? titleInfo.display : 'Loading publication...'}
      subtitle={
        titleInfo?.wasReformatted
          ? `Recorded identifier: ${titleInfo.original}`
          : null
      }
      headerExtra={
        paper ? (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <StatusBadge status="TYPE" tone="neutral" label={paper.type || 'Unclassified'} />
            <StatusBadge status={paper.access_level || 'PUBLIC'} />
            {paper.processing_status && paper.processing_status !== 'COMPLETED' && (
              <StatusBadge status={paper.processing_status} />
            )}
            {metaInfo?.sourceLabel && (
              <StatusBadge status="SOURCE" tone="primary" label={metaInfo.sourceLabel} />
            )}
            {domains.map((dm) => (
              <StatusBadge key={dm.domain_id} status="DOMAIN" tone="ai" label={dm.domain_name} />
            ))}
          </div>
        ) : null
      }
      footer={
        paper ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className={`btn ${isSaved ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => onToggleSave(paper.id, isSaved)}
            >
              <Bookmark size={15} fill={isSaved ? 'currentColor' : 'none'} />
              {isSaved ? 'Saved in Library' : 'Bookmark Paper'}
            </button>
            {paper.document_url && paper.access_level !== 'METADATA_ONLY' && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={downloading}
                onClick={handleAccessPdf}
              >
                <ExternalLink size={15} />
                {downloading ? 'Opening PDF...' : 'Access Document PDF'}
              </button>
            )}
          </>
        ) : null
      }
    >
      {loading && !paper ? (
        <LoadingState message="Loading publication record and computing vector similarity..." />
      ) : paper ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {downloadError && (
            <AlertBanner type="error" message={downloadError} onDismiss={() => setDownloadError('')} />
          )}

          <div className="meta-detail-grid" style={{ marginBottom: 0 }}>
            <div>
              <div className="meta-kv-label">Authors</div>
              <div className="meta-kv-value">
                {metaInfo.authors.length > 0 ? (
                  metaInfo.authors.join(', ')
                ) : (
                  <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    Not listed in record
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="meta-kv-label">Publication Year</div>
              <div className="meta-kv-value">{paper.year}</div>
            </div>
            <div>
              <div className="meta-kv-label">DOI</div>
              <div className="meta-kv-value mono">
                {paper.doi || <span style={{ color: 'var(--text-muted)' }}>Unavailable</span>}
              </div>
            </div>
            <div>
              <div className="meta-kv-label">Document Type</div>
              <div className="meta-kv-value">{paper.type || 'Not specified'}</div>
            </div>
          </div>

          {paper.error_message && (
            <AlertBanner type="warning" message={`Processing notice: ${paper.error_message}`} />
          )}

          {/* Abstract & Extracted PDF Text separated honestly */}
          <div>
            <h3 style={{ margin: '0 0 6px', fontSize: '0.94rem', fontWeight: 600 }}>
              Abstract
            </h3>
            {absInfo.manualAbstract ? (
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                {absInfo.manualAbstract}
              </p>
            ) : (
              <div className="paper-fallback-notice">
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  <Info size={14} />
                  No manual abstract provided
                </div>
                {absInfo.placeholderText && (
                  <div style={{ marginTop: '4px' }}>
                    Stored placeholder: <span className="mono">{absInfo.placeholderText}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {absInfo.extractedExcerpt && (
            <div style={{ padding: '12px 14px', borderRadius: 'var(--radius-md)', background: 'var(--color-ai-subtle)', border: '1px solid var(--color-ai-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-ai)', marginBottom: '6px' }}>
                <FileText size={14} />
                Automated PDF Text Excerpt (PyMuPDF)
              </div>
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
                {absInfo.extractedExcerpt}
              </p>
            </div>
          )}

          {/* Extracted Keywords & Topics */}
          {(keywords.length > 0 || extractedTopics.length > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {keywords.length > 0 && (
                <div>
                  <h4 style={{ margin: '0 0 6px', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Automatically Extracted Keywords
                  </h4>
                  <div className="keyword-row">
                    {keywords.map((kw) => (
                      <span key={kw} className="keyword-tag">{kw}</span>
                    ))}
                  </div>
                </div>
              )}
              {extractedTopics.length > 0 && (
                <div>
                  <h4 style={{ margin: '0 0 6px', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Assigned Subject Areas
                  </h4>
                  <div className="keyword-row">
                    {extractedTopics.map((tp) => (
                      <StatusBadge key={tp} status="TOPIC" tone="ai" label={tp} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Semantically Similar Papers */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--color-ai)' }}>
                <Sparkles size={15} />
                Semantically Related Publications
              </h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Cosine similarity in 384D embedding space — not a quality ranking
              </span>
            </div>

            {paper.similar_papers && paper.similar_papers.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {paper.similar_papers.map((sp) => {
                  const spTitle = formatPaperTitle(sp.title);
                  const spAuthors = formatAuthorList(sp.authors, 2);
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      className="similar-paper-item"
                      onClick={() => onSelectPaper(sp.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.89rem', color: 'var(--text-primary)' }}>
                          {spTitle.display}
                        </span>
                        <StatusBadge
                          status="SIMILARITY"
                          tone="ai"
                          label={`${(sp.similarity_score * 100).toFixed(1)}% Match`}
                        />
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '4px' }}>
                        {spAuthors ? `${spAuthors} · ` : 'Authors unavailable · '}
                        {sp.year}
                      </div>
                      {sp.abstract && !/^Uploaded research paper:/i.test(sp.abstract) && (
                        <p style={{ margin: 0, fontSize: '0.81rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                          {sp.abstract}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Vector similarity links are unavailable while embeddings are pending or absent.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
