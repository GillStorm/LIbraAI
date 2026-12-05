import React from 'react';
import { Bookmark, Sparkles, FileText } from 'lucide-react';
import StatusBadge from './StatusBadge';
import {
  formatPaperTitle,
  analyzePaperAbstract,
  cleanKeywords,
  getPaperMetadataInfo
} from '../../utils/formatters';

export default function PaperCard({
  paper,
  similarityScore = null,
  isSaved = false,
  onOpenDetail,
  onToggleSave,
  onFindSimilar
}) {
  const titleInfo = formatPaperTitle(paper.title);
  const absInfo = analyzePaperAbstract(paper);
  const metaInfo = getPaperMetadataInfo(paper);
  const { items: keywordItems, overflow: keywordOverflow } = cleanKeywords(paper.keywords, 4);

  return (
    <article className="paper-card">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div className="paper-card-top">
          <div className="paper-badges-group">
            {similarityScore !== null && (
              <StatusBadge
                status="SIMILARITY"
                tone="ai"
                icon={Sparkles}
                label={`${(similarityScore * 100).toFixed(1)}% Semantic Match`}
              />
            )}
            <StatusBadge status="TYPE" tone="neutral" label={paper.type || 'Unclassified'} />
            <StatusBadge status={paper.access_level || 'PUBLIC'} />
          </div>
          <span className="paper-year">{paper.year}</span>
        </div>

        <div>
          <h3 className="paper-title">{titleInfo.display}</h3>
          <p className={`paper-authors ${!metaInfo.authorsDisplay ? 'paper-authors-missing' : ''}`} style={{ marginTop: '4px' }}>
            {metaInfo.authorsDisplay
              ? metaInfo.authorsDisplay
              : 'Authors not listed in metadata'}
            {metaInfo.sourceLabel ? ` · ${metaInfo.sourceLabel}` : ''}
          </p>
        </div>

        {absInfo.manualAbstract ? (
          <p className="paper-abstract">{absInfo.manualAbstract}</p>
        ) : (
          <div className="paper-fallback-notice">
            <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: absInfo.extractedExcerpt ? '4px' : 0 }}>
              No author abstract provided
            </div>
            {absInfo.extractedExcerpt ? (
              <div style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                Extracted excerpt: {absInfo.extractedExcerpt}
              </div>
            ) : (
              <div>Only bibliographic title metadata is stored for this record.</div>
            )}
          </div>
        )}

        {keywordItems.length > 0 && (
          <div className="keyword-row" aria-label="Extracted keywords">
            {keywordItems.map((kw) => (
              <span key={kw} className="keyword-tag">{kw}</span>
            ))}
            {keywordOverflow > 0 && (
              <span className="keyword-tag" style={{ color: 'var(--text-muted)' }}>
                +{keywordOverflow} more
              </span>
            )}
          </div>
        )}
      </div>

      <div className="paper-card-footer">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ flex: 1 }}
          onClick={() => onOpenDetail(paper.id)}
        >
          <FileText size={14} />
          Full Details
        </button>

        {onFindSimilar && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ color: 'var(--color-ai)' }}
            onClick={() => onFindSimilar(paper.id)}
            title="View semantically related papers"
          >
            <Sparkles size={14} />
            Similar
          </button>
        )}

        <button
          type="button"
          className={`btn btn-sm ${isSaved ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => onToggleSave(paper.id, isSaved)}
          aria-pressed={isSaved}
          title={isSaved ? 'Remove bookmark' : 'Save paper to My Library'}
        >
          <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
          {isSaved ? 'Saved' : 'Save'}
        </button>
      </div>
    </article>
  );
}
