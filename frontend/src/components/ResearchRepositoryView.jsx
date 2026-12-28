import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { FileSearch } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import SearchBar from './ui/SearchBar';
import FilterBar from './ui/FilterBar';
import PaperCard from './ui/PaperCard';
import { LoadingState, EmptyState, ErrorState } from './ui/StateFeedback';
import { getPapers, getTopics } from '../api';
import { cleanKeywords, getPaperMetadataInfo } from '../utils/formatters';

const PAGE_SIZE = 18;

export default function ResearchRepositoryView({
  savedPaperIds,
  onToggleSave,
  onOpenPaperDetail
}) {
  const [papers, setPapers] = useState([]);
  const [topicsList, setTopicsList] = useState([]);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [accessFilter, setAccessFilter] = useState('');
  const [topicFilter, setTopicFilter] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCorpus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [papersData, topicsData] = await Promise.all([
        getPapers({ limit: 200 }),
        getTopics().catch(() => [])
      ]);
      setPapers(papersData || []);
      setTopicsList(topicsData || []);
    } catch (err) {
      setError(err.message || 'Unable to load research repository.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { loadCorpus(); }, 0);
    return () => clearTimeout(t);
  }, [loadCorpus]);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(papers.map((p) => p.year).filter(Boolean)));
    return years.sort((a, b) => b - a);
  }, [papers]);

  const availableTypes = useMemo(() => {
    const types = Array.from(new Set(papers.map((p) => p.type).filter(Boolean)));
    return types.sort();
  }, [papers]);

  const availableAccessLevels = useMemo(() => {
    const defaults = ['PUBLIC', 'CAMPUS_ONLY', 'RESTRICTED', 'METADATA_ONLY'];
    const present = new Set(papers.map((p) => p.access_level).filter(Boolean));
    return defaults.filter((lvl) => present.has(lvl) || true);
  }, [papers]);

  const availableTopics = useMemo(() => {
    const topicSet = new Set();
    topicsList.forEach((t) => topicSet.add(t.name));
    papers.forEach((p) => {
      (p.topics || []).forEach((t) => t?.name && topicSet.add(t.name));
      (p.extracted_topics || []).forEach((t) => t && topicSet.add(t));
    });
    return Array.from(topicSet).sort();
  }, [papers, topicsList]);

  const filteredPapers = useMemo(() => {
    const q = appliedSearch.trim().toLowerCase();
    return papers.filter((p) => {
      if (yearFilter && String(p.year) !== String(yearFilter)) return false;
      if (typeFilter && (p.type || '') !== typeFilter) return false;
      if (accessFilter && (p.access_level || 'PUBLIC') !== accessFilter) return false;

      if (topicFilter) {
        const paperTopicNames = [
          ...(p.topics || []).map((t) => t.name),
          ...(p.extracted_topics || [])
        ];
        if (!paperTopicNames.includes(topicFilter)) return false;
      }

      if (q) {
        const metaInfo = getPaperMetadataInfo(p);
        const { items: kws } = cleanKeywords(p.keywords);
        const haystack = [
          p.title,
          p.abstract,
          p.nlp_summary,
          p.doi,
          ...kws,
          ...metaInfo.authors
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [papers, appliedSearch, yearFilter, typeFilter, accessFilter, topicFilter]);

  const visiblePapers = useMemo(
    () => filteredPapers.slice(0, visibleCount),
    [filteredPapers, visibleCount]
  );

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setAppliedSearch(search);
    setVisibleCount(PAGE_SIZE);
  };

  const handleReset = () => {
    setSearch('');
    setAppliedSearch('');
    setYearFilter('');
    setTypeFilter('');
    setAccessFilter('');
    setTopicFilter('');
    setVisibleCount(PAGE_SIZE);
  };

  const hasActiveFilters = Boolean(
    appliedSearch || yearFilter || typeFilter || accessFilter || topicFilter
  );

  return (
    <div>
      <PageHeader
        eyebrow="Scholarly Corpus"
        title="Research Repository"
        subtitle="Browse indexed preprints, conference papers, and institutional uploads with transparent provenance and vector similarity linking."
      />

      <div className="toolbar-panel">
        <SearchBar
          value={search}
          onChange={(val) => {
            setSearch(val);
            if (!val) setAppliedSearch('');
          }}
          onSubmit={handleSearchSubmit}
          onClear={() => {
            setSearch('');
            setAppliedSearch('');
          }}
          placeholder="Search by title, abstract, author, DOI, or extracted keyword..."
          buttonLabel="Filter"
          loading={loading}
          ariaLabel="Filter research repository"
        />

        <FilterBar
          hasActiveFilters={hasActiveFilters}
          onReset={handleReset}
          resultSummary={`Showing ${visiblePapers.length} of ${filteredPapers.length} matching publications`}
        >
          <div className="filter-group">
            <label className="filter-label" htmlFor="paper-year-filter">Year</label>
            <select
              id="paper-year-filter"
              className="select-control"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
            >
              <option value="">All Years</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="paper-type-filter">Type</label>
            <select
              id="paper-type-filter"
              className="select-control"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
            >
              <option value="">All Types</option>
              {availableTypes.map((tp) => (
                <option key={tp} value={tp}>{tp}</option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="paper-access-filter">Access</label>
            <select
              id="paper-access-filter"
              className="select-control"
              value={accessFilter}
              onChange={(e) => {
                setAccessFilter(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
            >
              <option value="">All Access Levels</option>
              {availableAccessLevels.map((lvl) => (
                <option key={lvl} value={lvl}>{lvl.replace('_', ' ')}</option>
              ))}
            </select>
          </div>

          {availableTopics.length > 0 && (
            <div className="filter-group">
              <label className="filter-label" htmlFor="paper-topic-filter">Topic</label>
              <select
                id="paper-topic-filter"
                className="select-control"
                value={topicFilter}
                onChange={(e) => {
                  setTopicFilter(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
              >
                <option value="">All Topics</option>
                {availableTopics.map((tp) => (
                  <option key={tp} value={tp}>{tp}</option>
                ))}
              </select>
            </div>
          )}
        </FilterBar>
      </div>

      {loading ? (
        <LoadingState message="Loading research repository..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadCorpus} />
      ) : filteredPapers.length === 0 ? (
        <EmptyState
          icon={FileSearch}
          title="No publications match your filters"
          description="Try clearing some metadata filters or broadening your search terms."
          action={
            hasActiveFilters ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset}>
                Reset filters
              </button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="cards-grid">
            {visiblePapers.map((paper) => (
              <PaperCard
                key={paper.id}
                paper={paper}
                isSaved={savedPaperIds.has(paper.id)}
                onOpenDetail={onOpenPaperDetail}
                onToggleSave={onToggleSave}
                onFindSimilar={onOpenPaperDetail}
              />
            ))}
          </div>

          {visibleCount < filteredPapers.length && (
            <div style={{ textAlign: 'center', marginTop: '24px' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              >
                Load more publications ({filteredPapers.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
