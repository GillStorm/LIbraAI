import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Sparkles,
  Search,
  Tags,
  Compass,
  Info,
  Plus,
  Trash2,
  ExternalLink,
  RefreshCw,
  LogIn
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import SearchBar from './ui/SearchBar';
import PaperCard from './ui/PaperCard';
import StatusBadge from './ui/StatusBadge';
import { LoadingState, EmptyState, ErrorState, AlertBanner } from './ui/StateFeedback';
import {
  semanticSearch,
  getRecommendations,
  getUserInterests,
  addUserInterest,
  deleteUserInterest,
  getPapers,
  getDomains
} from '../api';
import { formatPaperTitle, cleanKeywords } from '../utils/formatters';

const EXAMPLE_QUERIES = [
  'Vision Transformers for medical image segmentation',
  'Federated learning for privacy-preserving healthcare data',
  'Self-supervised speech recognition in noisy environments',
  'Diffusion models for high-resolution image synthesis',
  'Convolutional neural networks for plant disease detection'
];

export default function SemanticSearchView({
  user,
  savedPaperIds,
  onToggleSave,
  onOpenPaperDetail,
  onOpenBookDetail,
  onOpenAuth
}) {
  const [subTab, setSubTab] = useState('search'); // 'search' | 'recommendations' | 'keywords'

  // Semantic Search state
  const [query, setQuery] = useState('');
  const [yearMin, setYearMin] = useState('');
  const [domainId, setDomainId] = useState('');
  const [domains, setDomains] = useState([]);
  const [results, setResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  // Recommendations & Interests state
  const [recommendations, setRecommendations] = useState([]);
  const [interests, setInterests] = useState([]);
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsError, setRecsError] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newKeywords, setNewKeywords] = useState('');
  const [savingInterest, setSavingInterest] = useState(false);

  // Extracted Keywords & Topics Explorer state
  const [corpusPapers, setCorpusPapers] = useState([]);
  const [corpusLoading, setCorpusLoading] = useState(false);

  useEffect(() => {
    getDomains().then((d) => setDomains(d || [])).catch(() => {});
  }, []);

  const loadRecommendationsAndInterests = useCallback(async () => {
    if (!user) {
      setRecommendations([]);
      setInterests([]);
      return;
    }
    setRecsLoading(true);
    setRecsError('');
    try {
      const [recsRes, intRes] = await Promise.all([
        getRecommendations(),
        getUserInterests()
      ]);
      setRecommendations(recsRes || []);
      setInterests(intRes || []);
    } catch (err) {
      setRecsError(err.message || 'Unable to load recommendations.');
    } finally {
      setRecsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (subTab === 'recommendations') {
      loadRecommendationsAndInterests();
    }
  }, [subTab, loadRecommendationsAndInterests]);

  useEffect(() => {
    if (subTab === 'keywords' && corpusPapers.length === 0) {
      setCorpusLoading(true);
      getPapers({ limit: 200 })
        .then((data) => setCorpusPapers(data || []))
        .catch(() => {})
        .finally(() => setCorpusLoading(false));
    }
  }, [subTab, corpusPapers.length]);

  const handleSearch = async (overrideQuery = null) => {
    const q = (overrideQuery !== null ? overrideQuery : query).trim();
    if (!q) return;

    setSearchLoading(true);
    setSearchError('');
    setHasSearched(true);
    try {
      const data = await semanticSearch(q, {
        year_min: yearMin ? parseInt(yearMin, 10) : undefined,
        domain_id: domainId ? parseInt(domainId, 10) : undefined,
        limit: 9
      });
      setResults(data || []);
    } catch (err) {
      setSearchError(err.message || 'Semantic search failed.');
    } finally {
      setSearchLoading(false);
    }
  };

  const handleAddInterest = async (e) => {
    e.preventDefault();
    if (!newTopic.trim()) return;
    setSavingInterest(true);
    setRecsError('');
    try {
      await addUserInterest({
        topic: newTopic.trim(),
        keywords: newKeywords.trim() || null
      });
      setNewTopic('');
      setNewKeywords('');
      await loadRecommendationsAndInterests();
    } catch (err) {
      setRecsError(err.message || 'Could not save research interest.');
    } finally {
      setSavingInterest(false);
    }
  };

  const handleDeleteInterest = async (interestId) => {
    try {
      await deleteUserInterest(interestId);
      await loadRecommendationsAndInterests();
    } catch (err) {
      setRecsError(err.message || 'Could not remove interest.');
    }
  };

  // Aggregate extracted keywords & curated topics from loaded papers
  const metadataSummary = useMemo(() => {
    const keywordFreq = new Map();
    const extractedTopicFreq = new Map();
    const curatedTopicFreq = new Map();

    corpusPapers.forEach((p) => {
      const { items } = cleanKeywords(p.keywords);
      items.forEach((kw) => keywordFreq.set(kw, (keywordFreq.get(kw) || 0) + 1));
      (p.extracted_topics || []).forEach((tp) =>
        extractedTopicFreq.set(tp, (extractedTopicFreq.get(tp) || 0) + 1)
      );
      (p.topics || []).forEach((tp) => {
        if (tp?.name) curatedTopicFreq.set(tp.name, (curatedTopicFreq.get(tp.name) || 0) + 1);
      });
    });

    const sortEntries = (map, max) =>
      Array.from(map.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, max);

    return {
      keywords: sortEntries(keywordFreq, 24),
      extractedTopics: sortEntries(extractedTopicFreq, 12),
      curatedTopics: sortEntries(curatedTopicFreq, 12)
    };
  }, [corpusPapers]);

  return (
    <div>
      <PageHeader
        eyebrow="Semantic Vector Engine · 384D Embeddings"
        title="AI Discovery"
        subtitle="Explore research by conceptual meaning, manage tailored recommendations, and inspect extracted keywords across the repository."
      />

      <div style={{ marginBottom: '20px' }}>
        <div className="segmented-tabs" role="tablist" aria-label="AI Discovery tools">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'search'}
            className={`segmented-tab ${subTab === 'search' ? 'active' : ''}`}
            onClick={() => setSubTab('search')}
          >
            <Search size={15} />
            Semantic Search
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'recommendations'}
            className={`segmented-tab ${subTab === 'recommendations' ? 'active' : ''}`}
            onClick={() => setSubTab('recommendations')}
          >
            <Compass size={15} />
            AI Recommendations
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'keywords'}
            className={`segmented-tab ${subTab === 'keywords' ? 'active' : ''}`}
            onClick={() => setSubTab('keywords')}
          >
            <Tags size={15} />
            Extracted Keywords &amp; Topics
          </button>
        </div>
      </div>

      {/* ================= TAB 1: SEMANTIC SEARCH ================= */}
      {subTab === 'search' && (
        <div>
          <div className="toolbar-panel">
            <SearchBar
              value={query}
              onChange={setQuery}
              onSubmit={(e) => {
                e.preventDefault();
                handleSearch();
              }}
              onClear={() => {
                setQuery('');
                setResults([]);
                setHasSearched(false);
              }}
              placeholder="Ask a natural-language research question or describe a methodology..."
              buttonLabel="Run Semantic Search"
              loading={searchLoading}
              variant="ai"
              ariaLabel="Semantic research search"
              rightSlot={
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select
                    aria-label="Minimum publication year"
                    className="select-control"
                    style={{ height: '40px' }}
                    value={yearMin}
                    onChange={(e) => setYearMin(e.target.value)}
                  >
                    <option value="">Any Year</option>
                    <option value="2024">2024+</option>
                    <option value="2022">2022+</option>
                    <option value="2020">2020+</option>
                    <option value="2018">2018+</option>
                  </select>
                  {domains.length > 0 && (
                    <select
                      aria-label="Research domain"
                      className="select-control"
                      style={{ height: '40px' }}
                      value={domainId}
                      onChange={(e) => setDomainId(e.target.value)}
                    >
                      <option value="">All Domains</option>
                      {domains.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              }
            />

            <div className="filter-chips">
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginRight: '4px' }}>
                Example queries:
              </span>
              {EXAMPLE_QUERIES.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    setQuery(prompt);
                    handleSearch(prompt);
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <div className="alert-banner alert-info" style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span style={{ fontSize: '0.84rem' }}>
                <strong>About similarity scores:</strong> Percentages represent cosine similarity between your query and paper abstract embeddings (<span className="mono">all-MiniLM-L6-v2</span>, 384D). They measure conceptual overlap, not scientific quality or peer-review status.
              </span>
            </div>
          </div>

          {searchError && <ErrorState message={searchError} onRetry={() => handleSearch()} />}

          {searchLoading ? (
            <LoadingState message="Encoding query vector and computing cosine similarity..." />
          ) : results.length > 0 ? (
            <div className="cards-grid">
              {results.map((item) => (
                <PaperCard
                  key={item.paper.id}
                  paper={item.paper}
                  similarityScore={item.similarity_score}
                  isSaved={savedPaperIds.has(item.paper.id)}
                  onOpenDetail={onOpenPaperDetail}
                  onToggleSave={onToggleSave}
                  onFindSimilar={onOpenPaperDetail}
                />
              ))}
            </div>
          ) : hasSearched && !searchError ? (
            <EmptyState
              icon={Search}
              title="No semantically close papers found"
              description="Try rephrasing your research concept or relaxing the minimum publication year filter."
            />
          ) : (
            <EmptyState
              icon={Sparkles}
              title="Search by scientific concept, not just exact keywords"
              description="Enter a research topic, problem statement, or methodology above to rank publications by semantic proximity."
            />
          )}
        </div>
      )}

      {/* ================= TAB 2: AI RECOMMENDATIONS & INTERESTS ================= */}
      {subTab === 'recommendations' && (
        <div>
          {!user ? (
            <EmptyState
              icon={Compass}
              title="Sign in for personalized recommendations"
              description="LibraAI tailors book and paper recommendations from your borrowing history, saved research papers, and declared interests."
              action={
                <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
                  <LogIn size={15} />
                  Sign In
                </button>
              }
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <AlertBanner type="error" message={recsError} onDismiss={() => setRecsError('')} />

              {/* User Research Interests */}
              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Declared Research Interests</h2>
                    <p className="section-subtitle">
                      Topics added here directly inform vector-based paper suggestions and book matching
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={loadRecommendationsAndInterests}
                    disabled={recsLoading}
                  >
                    <RefreshCw size={13} />
                    Refresh Recommendations
                  </button>
                </div>

                <form onSubmit={handleAddInterest} className="search-row" style={{ marginBottom: '14px' }}>
                  <input
                    type="text"
                    className="form-control"
                    style={{ flex: 1, minWidth: '200px', height: '38px' }}
                    placeholder="Primary research topic (e.g. Graph Neural Networks)"
                    value={newTopic}
                    onChange={(e) => setNewTopic(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    className="form-control"
                    style={{ flex: 1, minWidth: '200px', height: '38px' }}
                    placeholder="Optional keywords (e.g. molecular, message passing)"
                    value={newKeywords}
                    onChange={(e) => setNewKeywords(e.target.value)}
                  />
                  <button type="submit" className="btn btn-ai" disabled={savingInterest}>
                    <Plus size={15} />
                    {savingInterest ? 'Saving...' : 'Add Interest'}
                  </button>
                </form>

                {interests.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    No explicit research interests saved yet. Recommendations currently rely on your borrowing and reading history.
                  </p>
                ) : (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {interests.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '5px 10px',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-ai-subtle)',
                          border: '1px solid var(--color-ai-border)',
                          fontSize: '0.82rem'
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--color-ai)' }}>{item.topic}</span>
                        {item.keywords && (
                          <span style={{ color: 'var(--text-secondary)' }}>({item.keywords})</span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteInterest(item.id)}
                          aria-label={`Remove interest ${item.topic}`}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: '2px',
                            display: 'inline-flex'
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Recommendations Feed */}
              {recsLoading ? (
                <LoadingState message="Computing personalized book and research recommendations..." />
              ) : recommendations.length === 0 ? (
                <EmptyState
                  icon={Compass}
                  title="No recommendations returned"
                  description="Add a research interest above or save a few papers in the repository."
                />
              ) : (
                <div className="cards-grid">
                  {recommendations.map((rec) => {
                    const isPaper = rec.target_type === 'PAPER';
                    const displayTitle = isPaper ? formatPaperTitle(rec.title).display : rec.title;
                    return (
                      <article key={`${rec.target_type}-${rec.item_id}`} className="paper-card">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div className="paper-card-top">
                            <StatusBadge status={rec.target_type} />
                            {typeof rec.score === 'number' && (
                              <StatusBadge
                                status="SCORE"
                                tone="ai"
                                label={`${(rec.score * 100).toFixed(0)}% Relevance`}
                              />
                            )}
                          </div>

                          <h3 className="paper-title">{displayTitle}</h3>
                          <p className="paper-abstract">{rec.description}</p>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
                          {rec.reason && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--color-ai)' }}>
                              {rec.reason}
                            </div>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ width: '100%' }}
                            onClick={() =>
                              isPaper ? onOpenPaperDetail(rec.item_id) : onOpenBookDetail(rec.item_id)
                            }
                          >
                            {isPaper ? 'Inspect Paper & Similar' : 'Inspect Book & Availability'}
                            <ExternalLink size={13} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3: EXTRACTED KEYWORDS & TOPICS ================= */}
      {subTab === 'keywords' && (
        <div>
          {corpusLoading ? (
            <LoadingState message="Inspecting extracted and curated metadata across the repository..." />
          ) : (
            <div className="cards-grid-2col">
              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Automated PDF Keywords</h2>
                    <p className="section-subtitle">
                      Extracted heuristically by PyMuPDF ingestion from uploaded full-text PDFs
                    </p>
                  </div>
                </div>
                {metadataSummary.keywords.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                    No automated PDF keywords have been extracted yet. Upload a research PDF to trigger automated keyword indexing.
                  </p>
                ) : (
                  <div className="filter-chips">
                    {metadataSummary.keywords.map(([kw, count]) => (
                      <button
                        key={kw}
                        type="button"
                        className="chip-btn"
                        onClick={() => {
                          setSubTab('search');
                          setQuery(kw);
                          handleSearch(kw);
                        }}
                      >
                        {kw} <span style={{ opacity: 0.7 }}>({count})</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Subject &amp; Topic Classifications</h2>
                    <p className="section-subtitle">
                      Distinguishes curated repository topics from auto-assigned ingestion tags
                    </p>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Curated Repository Topics
                    </div>
                    {metadataSummary.curatedTopics.length === 0 ? (
                      <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                        No curated paper-topic links assigned in database.
                      </span>
                    ) : (
                      <div className="filter-chips">
                        {metadataSummary.curatedTopics.map(([tp, count]) => (
                          <StatusBadge key={tp} status="CURATED" tone="primary" label={`${tp} (${count})`} />
                        ))}
                      </div>
                    )}
                  </div>

                  <div style={{ paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Auto-Tagged Ingestion Areas
                    </div>
                    {metadataSummary.extractedTopics.length === 0 ? (
                      <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                        None recorded yet.
                      </span>
                    ) : (
                      <div className="filter-chips">
                        {metadataSummary.extractedTopics.map(([tp, count]) => (
                          <button
                            key={tp}
                            type="button"
                            className="chip-btn"
                            onClick={() => {
                              setSubTab('search');
                              setQuery(tp);
                              handleSearch(tp);
                            }}
                          >
                            {tp} ({count})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
