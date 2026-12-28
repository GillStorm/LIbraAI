import React, { useState, useEffect, useCallback } from 'react';
import { Compass, BookOpen, FileText, ArrowRight, Tags, Sparkles } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import SearchBar from './ui/SearchBar';
import StatusBadge from './ui/StatusBadge';
import { LoadingState, ErrorState, EmptyState } from './ui/StateFeedback';
import { getKnowledgeDomains } from '../api';

export default function ExploreDomainsView({ onOpenDomain, onOpenUnifiedSearch }) {
  const [domains, setDomains] = useState([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [sort, setSort] = useState('name');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDomains = useCallback(async (queryText = appliedSearch, sortMode = sort) => {
    setLoading(true);
    setError('');
    try {
      const data = await getKnowledgeDomains({
        search: queryText.trim() || undefined,
        sort: sortMode
      });
      setDomains(data || []);
    } catch (err) {
      setError(err.message || 'Unable to load academic knowledge domains.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, sort]);

  useEffect(() => {
    const t = setTimeout(() => { fetchDomains(appliedSearch, sort); }, 0);
    return () => clearTimeout(t);
  }, [appliedSearch, sort, fetchDomains]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setAppliedSearch(search);
  };

  const totalBooksMapped = domains.reduce((sum, d) => sum + (d.book_count || 0), 0);
  const totalPapersMapped = domains.reduce((sum, d) => sum + (d.paper_count || 0), 0);

  return (
    <div>
      <PageHeader
        eyebrow="Academic Taxonomy & Knowledge Map"
        title="Explore Domains"
        subtitle="Browse curated academic disciplines connecting physical library books and indexed research papers. Every count reflects live database mappings."
        actions={
          onOpenUnifiedSearch ? (
            <button type="button" className="btn btn-ai" onClick={onOpenUnifiedSearch}>
              <Sparkles size={15} />
              Unified AI Search
            </button>
          ) : null
        }
      />

      <div className="toolbar-panel">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            if (!val) setAppliedSearch('');
          }}
          onSubmit={handleSubmit}
          onClear={() => {
            setSearch('');
            setAppliedSearch('');
          }}
          placeholder="Search academic domains by name or focus area..."
          buttonLabel="Search Domains"
          loading={loading}
          ariaLabel="Search academic domains"
          rightSlot={
            <select
              aria-label="Sort domains"
              className="select-control"
              style={{ height: '40px' }}
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="name">Sort: A–Z</option>
              <option value="resources">Sort: Most Resources</option>
            </select>
          }
        />

        {!loading && !error && (
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '10px' }}>
            <span><strong>{domains.length}</strong> active domain{domains.length === 1 ? '' : 's'}</span>
            <span><strong>{totalBooksMapped}</strong> book mapping{totalBooksMapped === 1 ? '' : 's'}</span>
            <span><strong>{totalPapersMapped}</strong> paper mapping{totalPapersMapped === 1 ? '' : 's'}</span>
          </div>
        )}
      </div>

      {loading ? (
        <LoadingState message="Loading academic knowledge domains..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => fetchDomains(appliedSearch, sort)} />
      ) : domains.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="No academic domains match your search"
          description="Try clearing the search query to browse all available knowledge domains."
          action={
            appliedSearch ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearch('');
                  setAppliedSearch('');
                }}
              >
                Show all domains
              </button>
            ) : null
          }
        />
      ) : (
        <div className="cards-grid">
          {domains.map((domain) => (
            <article key={domain.domain_id} className="paper-card" style={{ gap: '14px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div className="paper-card-top">
                  <StatusBadge
                    status="DOMAIN"
                    tone={domain.total_resource_count > 0 ? 'primary' : 'neutral'}
                    label={`${domain.total_resource_count} resource${domain.total_resource_count === 1 ? '' : 's'}`}
                  />
                  {domain.pending_review_count > 0 && domain.approved_count === 0 ? (
                    <StatusBadge status="PENDING" tone="warning" label="Pending Review" />
                  ) : domain.approved_count > 0 ? (
                    <StatusBadge status="APPROVED" tone="success" label={`${domain.approved_count} Verified`} />
                  ) : null}
                </div>

                <div>
                  <h2 className="paper-title" style={{ fontSize: '1.08rem', marginBottom: '6px' }}>
                    {domain.domain_name}
                  </h2>
                  <p className="paper-abstract" style={{ WebkitLineClamp: 3 }}>
                    {domain.description || 'No description recorded for this domain yet.'}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--text-secondary)', paddingTop: '4px' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <BookOpen size={14} color="var(--color-primary)" />
                    <strong>{domain.book_count}</strong> {domain.book_count === 1 ? 'book' : 'books'}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <FileText size={14} color="var(--color-ai)" />
                    <strong>{domain.paper_count}</strong> {domain.paper_count === 1 ? 'paper' : 'papers'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <Tags size={13} color="var(--text-muted)" aria-hidden="true" />
                  {domain.related_topics && domain.related_topics.length > 0 ? (
                    domain.related_topics.slice(0, 4).map((topic) => (
                      <span key={topic} className="keyword-tag">{topic}</span>
                    ))
                  ) : (
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      No curated topics linked yet
                    </span>
                  )}
                </div>
              </div>

              <div className="paper-card-footer">
                <a
                  href={`/domains/${domain.domain_id}`}
                  className="btn btn-primary btn-sm"
                  style={{ width: '100%' }}
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenDomain(domain.domain_id);
                  }}
                >
                  Explore Domain
                  <ArrowRight size={14} />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
