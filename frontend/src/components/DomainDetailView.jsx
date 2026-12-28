import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Sparkles,
  TrendingUp,
  Tags,
  Compass,
  Route,
  Heart
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import StatusBadge from './ui/StatusBadge';
import SearchBar from './ui/SearchBar';
import { LoadingState, ErrorState, EmptyState, AlertBanner } from './ui/StateFeedback';
import {
  getKnowledgeDomainDetail,
  getDomainPreferences,
  addDomainPreference,
  deleteDomainPreference
} from '../api';
import { formatPaperTitle, getPaperMetadataInfo, analyzePaperAbstract } from '../utils/formatters';

export default function DomainDetailView({
  domainId,
  user,
  onBack,
  onOpenDomain,
  onOpenBookDetail,
  onOpenPaperDetail,
  onOpenPathway,
  onOpenAuth
}) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resourceFilter, setResourceFilter] = useState('ALL'); // 'ALL' | 'BOOK' | 'PAPER'
  const [searchText, setSearchText] = useState('');
  const [isPreferred, setIsPreferred] = useState(false);
  const [prefBusy, setPrefBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getKnowledgeDomainDetail(domainId);
      setDetail(data);
      if (user) {
        try {
          const prefs = await getDomainPreferences();
          setIsPreferred(prefs.some((p) => p.domain_id === Number(domainId)));
        } catch {
          setIsPreferred(false);
        }
      } else {
        setIsPreferred(false);
      }
    } catch (err) {
      setError(err.message || 'Unable to load domain details.');
    } finally {
      setLoading(false);
    }
  }, [domainId, user]);

  useEffect(() => {
    const t = setTimeout(() => { loadDetail(); }, 0);
    return () => clearTimeout(t);
  }, [loadDetail]);

  const handleTogglePreference = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setPrefBusy(true);
    setNotice('');
    try {
      if (isPreferred) {
        await deleteDomainPreference(Number(domainId));
        setIsPreferred(false);
        setNotice('Removed domain from your recommendation preferences.');
      } else {
        await addDomainPreference(Number(domainId));
        setIsPreferred(true);
        setNotice('Added domain to your recommendation preferences.');
      }
    } catch (err) {
      setError(err.message || 'Could not update domain preference.');
    } finally {
      setPrefBusy(false);
    }
  };

  const combinedResources = useMemo(() => {
    if (!detail) return [];
    const books = (detail.books || []).map((b) => ({
      resource_type: 'BOOK',
      resource_id: b.id,
      title: b.title,
      year: b.year,
      authors: (b.authors || []).map((a) => a.name).filter(Boolean),
      description: b.description || '',
      category: b.category?.name || null,
      availability: `${b.available_copies_count} / ${b.total_copies_count} copies available`,
      relevance_score: b.relevance_score,
      review_status: b.review_status,
      assignment_source: b.assignment_source
    }));
    const papers = (detail.papers || []).map((p) => {
      const absInfo = analyzePaperAbstract(p);
      const meta = getPaperMetadataInfo(p);
      return {
        resource_type: 'PAPER',
        resource_id: p.id,
        title: formatPaperTitle(p.title).display,
        year: p.year,
        authors: meta.authors,
        description: absInfo.manualAbstract || absInfo.extractedExcerpt || '',
        access_level: p.access_level || 'PUBLIC',
        relevance_score: p.relevance_score,
        review_status: p.review_status,
        assignment_source: p.assignment_source
      };
    });

    const merged = [...books, ...papers];
    const q = searchText.trim().toLowerCase();
    return merged
      .filter((item) => {
        if (resourceFilter !== 'ALL' && item.resource_type !== resourceFilter) return false;
        if (q) {
          const hay = `${item.title} ${item.description} ${item.authors.join(' ')}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => b.relevance_score - a.relevance_score || (b.year || 0) - (a.year || 0));
  }, [detail, resourceFilter, searchText]);

  if (loading) {
    return <LoadingState message="Loading domain resources and recommendations..." />;
  }

  if (error || !detail) {
    return (
      <div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: '12px' }}>
          <ArrowLeft size={14} />
          Back to Explore Domains
        </button>
        <ErrorState message={error || 'Domain not found.'} onRetry={loadDetail} />
      </div>
    );
  }

  return (
    <div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: '10px' }}>
        <ArrowLeft size={14} />
        Back to Explore Domains
      </button>

      <PageHeader
        eyebrow={`Knowledge Domain #${detail.domain_id}`}
        title={detail.domain_name}
        subtitle={detail.description || 'Academic knowledge domain connecting books and research papers.'}
        actions={
          <>
            <button
              type="button"
              className={`btn ${isPreferred ? 'btn-primary' : 'btn-secondary'}`}
              onClick={handleTogglePreference}
              disabled={prefBusy}
            >
              <Heart size={15} fill={isPreferred ? 'currentColor' : 'none'} />
              {isPreferred ? 'Preferred Domain' : 'Follow Domain'}
            </button>
            {onOpenPathway && (
              <button
                type="button"
                className="btn btn-ai"
                onClick={() => onOpenPathway(detail.domain_id)}
              >
                <Route size={15} />
                View Learning Pathway
              </button>
            )}
          </>
        }
      />

      <AlertBanner type="success" message={notice} onDismiss={() => setNotice('')} />

      {/* Real Counts & Topics Strip */}
      <div className="cards-grid-2col" style={{ marginBottom: '20px' }}>
        <section className="surface-card surface-card-compact">
          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <div className="meta-kv-label">Books</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                {detail.book_count}
              </div>
            </div>
            <div>
              <div className="meta-kv-label">Research Papers</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--color-ai)' }}>
                {detail.paper_count}
              </div>
            </div>
            <div>
              <div className="meta-kv-label">Verified</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--status-success-text)' }}>
                {detail.approved_count}
              </div>
            </div>
            <div>
              <div className="meta-kv-label">Pending Review</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--color-gold-text)' }}>
                {detail.pending_review_count}
              </div>
            </div>
          </div>
        </section>

        <section className="surface-card surface-card-compact">
          <div className="meta-kv-label" style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '8px' }}>
            <Tags size={13} />
            Related Topics &amp; Connected Domains
          </div>
          <div className="filter-chips">
            {detail.related_topics?.map((tp) => (
              <span key={tp} className="keyword-tag">{tp}</span>
            ))}
            {detail.related_domains?.map((rd) => (
              <button
                key={rd.domain_id}
                type="button"
                className="chip-btn"
                onClick={() => onOpenDomain(rd.domain_id)}
              >
                {rd.domain_name} ({rd.shared_resource_count} shared)
              </button>
            ))}
            {(!detail.related_topics?.length && !detail.related_domains?.length) && (
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                No curated topics or cross-domain links recorded yet.
              </span>
            )}
          </div>
        </section>
      </div>

      {/* Popular & AI-Recommended Resources */}
      <div className="cards-grid-2col" style={{ marginBottom: '24px' }}>
        <section className="surface-card">
          <div className="section-header">
            <h2 className="section-title">
              <TrendingUp size={17} color="var(--color-primary)" />
              Popular Resources
            </h2>
          </div>
          {detail.popular_resources?.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {detail.popular_resources.map((item) => (
                <button
                  key={`${item.resource_type}-${item.resource_id}`}
                  type="button"
                  className="similar-paper-item"
                  onClick={() =>
                    item.resource_type === 'BOOK'
                      ? onOpenBookDetail(item.resource_id)
                      : onOpenPaperDetail(item.resource_id)
                  }
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                    <StatusBadge status={item.resource_type} />
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {item.activity_count} {item.activity_metric}
                    </span>
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '0.89rem', color: 'var(--text-primary)' }}>
                    {item.resource_type === 'PAPER' ? formatPaperTitle(item.title).display : item.title}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              No borrow transactions or paper interactions have been recorded in this domain yet.
            </p>
          )}
        </section>

        <section className="surface-card">
          <div className="section-header">
            <h2 className="section-title">
              <Sparkles size={17} color="var(--color-ai)" />
              Recommended Resources
            </h2>
          </div>
          {detail.recommended_resources?.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {detail.recommended_resources.slice(0, 4).map((item) => (
                <button
                  key={`rec-${item.resource_type}-${item.resource_id}`}
                  type="button"
                  className="similar-paper-item"
                  onClick={() =>
                    item.resource_type === 'BOOK'
                      ? onOpenBookDetail(item.resource_id)
                      : onOpenPaperDetail(item.resource_id)
                  }
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '3px' }}>
                    <StatusBadge status={item.resource_type} />
                    <StatusBadge
                      status="REL"
                      tone="ai"
                      label={`${Math.round(item.relevance_score * 100)}% relevance`}
                    />
                  </div>
                  <div style={{ fontWeight: 600, fontSize: '0.89rem', color: 'var(--text-primary)' }}>
                    {item.resource_type === 'PAPER' ? formatPaperTitle(item.title).display : item.title}
                  </div>
                  {item.reason && (
                    <div style={{ fontSize: '0.77rem', color: 'var(--color-ai)', marginTop: '2px' }}>
                      {item.reason}
                    </div>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              No resources are currently mapped to this domain.
            </p>
          )}
        </section>
      </div>

      {/* Combined Books & Research Papers Catalog */}
      <section className="surface-card">
        <div className="section-header">
          <div>
            <h2 className="section-title">
              <Compass size={17} color="var(--color-primary)" />
              Books &amp; Research Papers ({combinedResources.length})
            </h2>
            <p className="section-subtitle">
              Unified listing ordered by domain relevance score. Automated mappings display their review status transparently.
            </p>
          </div>
          <div className="segmented-tabs" role="tablist" aria-label="Resource type filter">
            {[
              { id: 'ALL', label: `All (${detail.total_resource_count})` },
              { id: 'BOOK', label: `Books (${detail.book_count})` },
              { id: 'PAPER', label: `Papers (${detail.paper_count})` }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={resourceFilter === tab.id}
                className={`segmented-tab ${resourceFilter === tab.id ? 'active' : ''}`}
                onClick={() => setResourceFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <SearchBar
            value={searchText}
            onChange={setSearchText}
            onSubmit={(e) => e.preventDefault()}
            onClear={() => setSearchText('')}
            placeholder="Filter books and papers within this domain..."
            buttonLabel="Filter"
            ariaLabel="Filter domain resources"
          />
        </div>

        {combinedResources.length === 0 ? (
          <EmptyState
            icon={detail.total_resource_count === 0 ? Compass : FileText}
            title={
              detail.total_resource_count === 0
                ? 'No resources mapped to this domain yet'
                : 'No matching resources in this domain'
            }
            description={
              detail.total_resource_count === 0
                ? 'An authorized librarian can map books or papers to this domain from the Librarian Desk.'
                : 'Try switching the resource type tab or clearing the filter text.'
            }
          />
        ) : (
          <div className="cards-grid">
            {combinedResources.map((item) => (
              <article key={`${item.resource_type}-${item.resource_id}`} className="paper-card">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div className="paper-card-top">
                    <div className="paper-badges-group">
                      <StatusBadge status={item.resource_type} />
                      <StatusBadge
                        status="SCORE"
                        tone="ai"
                        label={`${Math.round(item.relevance_score * 100)}%`}
                      />
                      {item.review_status === 'PENDING_REVIEW' && (
                        <StatusBadge status="PENDING" tone="warning" label="Unreviewed" />
                      )}
                    </div>
                    <span className="paper-year">{item.year}</span>
                  </div>

                  <h3 className="paper-title">{item.title}</h3>
                  <p className={`paper-authors ${!item.authors.length ? 'paper-authors-missing' : ''}`}>
                    {item.authors.length > 0 ? item.authors.join(', ') : 'Authors not listed'}
                  </p>

                  {item.description ? (
                    <p className="paper-abstract">{item.description}</p>
                  ) : (
                    <div className="paper-fallback-notice">
                      {item.resource_type === 'BOOK'
                        ? `${item.category ? `Category: ${item.category} · ` : ''}${item.availability}`
                        : 'No manual abstract provided.'}
                    </div>
                  )}
                </div>

                <div className="paper-card-footer">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%' }}
                    onClick={() =>
                      item.resource_type === 'BOOK'
                        ? onOpenBookDetail(item.resource_id)
                        : onOpenPaperDetail(item.resource_id)
                    }
                  >
                    {item.resource_type === 'BOOK' ? <BookOpen size={14} /> : <FileText size={14} />}
                    {item.resource_type === 'BOOK' ? 'View Book & Copies' : 'View Paper Details'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
