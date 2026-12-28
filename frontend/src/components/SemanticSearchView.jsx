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
  LogIn,
  BookOpen,
  FileText,
  Route,
  Wrench,
  Heart,
  History
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import SearchBar from './ui/SearchBar';
import PaperCard from './ui/PaperCard';
import StatusBadge from './ui/StatusBadge';
import PathwaysView from './PathwaysView';
import AdvancedDiscoveryPanel from './AdvancedDiscoveryPanel';
import { LoadingState, EmptyState, ErrorState, AlertBanner } from './ui/StateFeedback';
import {
  semanticSearch,
  unifiedSearch,
  getSearchHistory,
  getKnowledgeDomains,
  getUnifiedRecommendations,
  getUserInterests,
  addUserInterest,
  deleteUserInterest,
  getDomainPreferences,
  addDomainPreference,
  deleteDomainPreference,
  getPapers,
  getDomains
} from '../api';
import { formatPaperTitle, cleanKeywords } from '../utils/formatters';

const EXAMPLE_QUERIES = [
  'Vision Transformers for medical image segmentation',
  'Database systems and data-intensive architectures',
  'Deep learning textbook and neural networks',
  'Federated learning for privacy-preserving healthcare data',
  'Reinforcement learning for autonomous driving'
];

export default function SemanticSearchView({
  user,
  initialSubTab = 'unified',
  initialPathwayDomainId = null,
  savedPaperIds,
  onToggleSave,
  onOpenPaperDetail,
  onOpenBookDetail,
  onOpenDomain,
  onOpenAuth
}) {
  const [subTab, setSubTab] = useState(initialSubTab);

  useEffect(() => {
    if (!initialSubTab) return;
    const t = setTimeout(() => { setSubTab(initialSubTab); }, 0);
    return () => clearTimeout(t);
  }, [initialSubTab]);

  // Knowledge domains (used across Unified Search, Pathways, Recommendations, Advanced Tools)
  const [knowledgeDomains, setKnowledgeDomains] = useState([]);
  const [legacyDomains, setLegacyDomains] = useState([]);

  useEffect(() => {
    getKnowledgeDomains().then((d) => setKnowledgeDomains(d || [])).catch(() => {});
    getDomains().then((d) => setLegacyDomains(d || [])).catch(() => {});
  }, []);

  // Unified Search (Milestone 6) state
  const [uQuery, setUQuery] = useState('');
  const [uDomainId, setUDomainId] = useState('');
  const [uType, setUType] = useState('ALL');
  const [uYearMin, setUYearMin] = useState('');
  const [uPage, setUPage] = useState(1);
  const [uResponse, setUResponse] = useState(null);
  const [uLoading, setULoading] = useState(false);
  const [uError, setUError] = useState('');
  const [searchHistory, setSearchHistory] = useState([]);

  // Paper-only Semantic Search (preserved existing endpoint)
  const [query, setQuery] = useState('');
  const [yearMin, setYearMin] = useState('');
  const [domainId, setDomainId] = useState('');
  const [results, setResults] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  // Recommendations, Interests & Domain Preferences (Milestone 8)
  const [recsPayload, setRecsPayload] = useState(null);
  const [interests, setInterests] = useState([]);
  const [domainPrefs, setDomainPrefs] = useState([]);
  const [recsDomainFilter, setRecsDomainFilter] = useState('');
  const [recsLoading, setRecsLoading] = useState(false);
  const [recsError, setRecsError] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newKeywords, setNewKeywords] = useState('');
  const [savingInterest, setSavingInterest] = useState(false);

  // Extracted Keywords & Topics Explorer state
  const [corpusPapers, setCorpusPapers] = useState([]);
  const [corpusLoading, setCorpusLoading] = useState(false);

  const loadSearchHistory = useCallback(() => {
    if (!user) {
      setSearchHistory([]);
      return;
    }
    getSearchHistory(8).then((h) => setSearchHistory(h || [])).catch(() => {});
  }, [user]);

  useEffect(() => {
    if (subTab !== 'unified') return;
    const t = setTimeout(() => { loadSearchHistory(); }, 0);
    return () => clearTimeout(t);
  }, [subTab, loadSearchHistory]);

  const handleUnifiedSearch = async (overrideQuery = null, pageNum = 1) => {
    const q = (overrideQuery !== null ? overrideQuery : uQuery).trim();
    if (!q) return;
    setULoading(true);
    setUError('');
    setUPage(pageNum);
    try {
      const data = await unifiedSearch(q, {
        domain_id: uDomainId ? Number(uDomainId) : undefined,
        resource_type: uType,
        year_min: uYearMin ? Number(uYearMin) : undefined,
        page: pageNum,
        page_size: 9
      });
      setUResponse(data);
      if (user) loadSearchHistory();
    } catch (err) {
      setUError(err.message || 'Unified semantic search failed.');
    } finally {
      setULoading(false);
    }
  };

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

  const loadRecommendationsAndInterests = useCallback(async () => {
    if (!user) {
      setRecsPayload(null);
      setInterests([]);
      setDomainPrefs([]);
      return;
    }
    setRecsLoading(true);
    setRecsError('');
    try {
      const [recsRes, intRes, prefRes] = await Promise.all([
        getUnifiedRecommendations(recsDomainFilter ? Number(recsDomainFilter) : null),
        getUserInterests(),
        getDomainPreferences()
      ]);
      setRecsPayload(recsRes || null);
      setInterests(intRes || []);
      setDomainPrefs(prefRes || []);
    } catch (err) {
      setRecsError(err.message || 'Unable to load recommendations.');
    } finally {
      setRecsLoading(false);
    }
  }, [user, recsDomainFilter]);

  useEffect(() => {
    if (subTab !== 'recommendations') return;
    const t = setTimeout(() => { loadRecommendationsAndInterests(); }, 0);
    return () => clearTimeout(t);
  }, [subTab, loadRecommendationsAndInterests]);

  useEffect(() => {
    if (subTab !== 'keywords' || corpusPapers.length > 0) return;
    let cancelled = false;
    const t = setTimeout(() => {
      setCorpusLoading(true);
      getPapers({ limit: 200 })
        .then((data) => { if (!cancelled) setCorpusPapers(data || []); })
        .catch(() => {})
        .finally(() => { if (!cancelled) setCorpusLoading(false); });
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [subTab, corpusPapers.length]);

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

  const handleToggleDomainPref = async (domId) => {
    const isSaved = domainPrefs.some((p) => p.domain_id === domId);
    try {
      if (isSaved) {
        await deleteDomainPreference(domId);
      } else {
        await addDomainPreference(domId);
      }
      await loadRecommendationsAndInterests();
    } catch (err) {
      setRecsError(err.message || 'Could not update domain preference.');
    }
  };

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

  const recommendations = recsPayload?.recommendations || [];
  const prefDomainIds = new Set(domainPrefs.map((p) => p.domain_id));

  return (
    <div>
      <PageHeader
        eyebrow="Semantic Vector Engine · 384D Embeddings"
        title="AI Discovery"
        subtitle="Unified search across books and papers, rule-based knowledge pathways, domain-aware recommendations, and grounded research tools."
      />

      <div style={{ marginBottom: '20px' }}>
        <div className="segmented-tabs" role="tablist" aria-label="AI Discovery tools">
          {[
            { id: 'unified', label: 'Unified Search', icon: Sparkles },
            { id: 'search', label: 'Paper Search', icon: Search },
            { id: 'pathways', label: 'Knowledge Pathways', icon: Route },
            { id: 'recommendations', label: 'Recommendations', icon: Compass },
            { id: 'advanced', label: 'Compare · Graph · Assistant', icon: Wrench },
            { id: 'keywords', label: 'Keywords & Topics', icon: Tags }
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={subTab === tab.id}
                className={`segmented-tab ${subTab === tab.id ? 'active' : ''}`}
                onClick={() => setSubTab(tab.id)}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ================= TAB 1: UNIFIED SEMANTIC SEARCH (BOOKS + PAPERS) ================= */}
      {subTab === 'unified' && (
        <div>
          <div className="toolbar-panel">
            <SearchBar
              value={uQuery}
              onChange={setUQuery}
              onSubmit={(e) => {
                e.preventDefault();
                handleUnifiedSearch(null, 1);
              }}
              onClear={() => {
                setUQuery('');
                setUResponse(null);
              }}
              placeholder="Search both books and research papers by natural language..."
              buttonLabel="Search All"
              loading={uLoading}
              variant="ai"
              ariaLabel="Unified semantic search"
              rightSlot={
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select aria-label="Resource type" className="select-control" style={{ height: '40px' }} value={uType} onChange={(e) => setUType(e.target.value)}>
                    <option value="ALL">Books &amp; Papers</option>
                    <option value="BOOK">Books Only</option>
                    <option value="PAPER">Papers Only</option>
                  </select>
                  <select aria-label="Knowledge domain" className="select-control" style={{ height: '40px' }} value={uDomainId} onChange={(e) => setUDomainId(e.target.value)}>
                    <option value="">All Domains</option>
                    {knowledgeDomains.map((d) => (
                      <option key={d.domain_id} value={d.domain_id}>{d.domain_name}</option>
                    ))}
                  </select>
                  <select aria-label="Minimum year" className="select-control" style={{ height: '40px' }} value={uYearMin} onChange={(e) => setUYearMin(e.target.value)}>
                    <option value="">Any Year</option>
                    <option value="2024">2024+</option>
                    <option value="2022">2022+</option>
                    <option value="2020">2020+</option>
                    <option value="2016">2016+</option>
                  </select>
                </div>
              }
            />

            <div className="filter-chips">
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginRight: '4px' }}>
                Try:
              </span>
              {EXAMPLE_QUERIES.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    setUQuery(prompt);
                    handleUnifiedSearch(prompt, 1);
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>

            {searchHistory.length > 0 && (
              <div className="filter-chips" style={{ marginTop: '8px' }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <History size={12} /> Recent:
                </span>
                {searchHistory.slice(0, 5).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    className="chip-btn"
                    onClick={() => {
                      setUQuery(h.query);
                      handleUnifiedSearch(h.query, 1);
                    }}
                  >
                    {h.query}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="alert-banner alert-info" style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span style={{ fontSize: '0.84rem' }}>
                <strong>Semantic similarity notice:</strong> Scores measure cosine similarity against shared 384D embeddings (<span className="mono">all-MiniLM-L6-v2</span>), <em>not</em> resource quality or scientific validity. Books without stored synopses are indexed strictly from bibliographic metadata and labeled below.
              </span>
            </div>
          </div>

          {uError && <ErrorState message={uError} onRetry={() => handleUnifiedSearch(null, uPage)} />}

          {uLoading ? (
            <LoadingState message="Searching books and research papers in shared 384D vector space..." />
          ) : uResponse ? (
            uResponse.results.length === 0 ? (
              <EmptyState icon={Search} title="No matching books or papers" description="Try broadening your query or clearing the domain/year filters." />
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <span>Showing {uResponse.results.length} of {uResponse.total} results · mode: <span className="mono">{uResponse.search_mode}</span></span>
                  <span>Page {uResponse.page}</span>
                </div>
                <div className="cards-grid">
                  {uResponse.results.map((item) => {
                    const isPaper = item.resource_type === 'PAPER';
                    return (
                      <article key={`${item.resource_type}-${item.resource_id}`} className="paper-card">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div className="paper-card-top">
                            <div className="paper-badges-group">
                              <StatusBadge status={item.resource_type} />
                              <StatusBadge
                                status="SIM"
                                tone="ai"
                                label={`${(item.similarity_score * 100).toFixed(1)}% similarity`}
                              />
                            </div>
                            <span className="paper-year">{item.year}</span>
                          </div>

                          <h3 className="paper-title">{isPaper ? formatPaperTitle(item.title).display : item.title}</h3>
                          <p className={`paper-authors ${!item.authors?.length ? 'paper-authors-missing' : ''}`}>
                            {item.authors?.length ? item.authors.join(', ') : 'Authors not listed'}
                          </p>

                          {item.domain && (
                            <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                              {(item.domains?.length ? item.domains.slice(0, 2) : [{ domain_name: item.domain }]).map((dm) => (
                                dm.domain_id && onOpenDomain ? (
                                  <button key={dm.domain_id} type="button" className="chip-btn" style={{ padding: '2px 8px', fontSize: '0.73rem' }} onClick={() => onOpenDomain(dm.domain_id)}>
                                    {dm.domain_name}
                                  </button>
                                ) : (
                                  <span key={dm.domain_name} className="keyword-tag">{dm.domain_name}</span>
                                )
                              ))}
                            </div>
                          )}

                          {item.description ? (
                            <p className="paper-abstract">{item.description}</p>
                          ) : item.metadata_note ? (
                            <div className="paper-fallback-notice">{item.metadata_note}</div>
                          ) : null}
                        </div>

                        <div className="paper-card-footer">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ width: '100%' }}
                            onClick={() => (isPaper ? onOpenPaperDetail(item.resource_id) : onOpenBookDetail(item.resource_id))}
                          >
                            {isPaper ? <FileText size={14} /> : <BookOpen size={14} />}
                            {isPaper ? 'View Paper Details' : 'View Book & Copies'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
                {uResponse.total > uResponse.page_size && (
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', marginTop: '20px' }}>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={uPage <= 1} onClick={() => handleUnifiedSearch(null, uPage - 1)}>
                      Previous
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={uPage * uResponse.page_size >= uResponse.total} onClick={() => handleUnifiedSearch(null, uPage + 1)}>
                      Next
                    </button>
                  </div>
                )}
              </>
            )
          ) : (
            <EmptyState
              icon={Sparkles}
              title="Discover books and research papers together"
              description="Ask a natural-language question above to retrieve semantically similar catalog books and research papers in one ranked list."
            />
          )}
        </div>
      )}

      {/* ================= TAB 2: EXISTING PAPER-ONLY SEMANTIC SEARCH ================= */}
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
              placeholder="Ask a natural-language research question (papers only)..."
              buttonLabel="Run Paper Search"
              loading={searchLoading}
              variant="ai"
              ariaLabel="Semantic research search"
              rightSlot={
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <select aria-label="Minimum publication year" className="select-control" style={{ height: '40px' }} value={yearMin} onChange={(e) => setYearMin(e.target.value)}>
                    <option value="">Any Year</option>
                    <option value="2024">2024+</option>
                    <option value="2022">2022+</option>
                    <option value="2020">2020+</option>
                    <option value="2018">2018+</option>
                  </select>
                  {legacyDomains.length > 0 && (
                    <select aria-label="Research domain" className="select-control" style={{ height: '40px' }} value={domainId} onChange={(e) => setDomainId(e.target.value)}>
                      <option value="">All Domains</option>
                      {legacyDomains.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              }
            />
          </div>

          <div className="alert-banner alert-info" style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span style={{ fontSize: '0.84rem' }}>
                Preserves the original <span className="mono">GET /papers/search</span> endpoint. Percentages indicate cosine similarity, not scientific quality.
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
            <EmptyState icon={Search} title="No semantically close papers found" description="Try rephrasing your query or relaxing the year filter." />
          ) : (
            <EmptyState icon={Sparkles} title="Legacy Research Paper Search" description="Search indexed research papers directly using 384D abstract embeddings." />
          )}
        </div>
      )}

      {/* ================= TAB 3: AI KNOWLEDGE PATHWAYS ================= */}
      {subTab === 'pathways' && (
        <PathwaysView
          user={user}
          initialDomainId={initialPathwayDomainId}
          onOpenBookDetail={onOpenBookDetail}
          onOpenPaperDetail={onOpenPaperDetail}
          onOpenAuth={onOpenAuth}
        />
      )}

      {/* ================= TAB 4: IMPROVED RECOMMENDATIONS & PREFERENCES ================= */}
      {subTab === 'recommendations' && (
        <div>
          {!user ? (
            <EmptyState
              icon={Compass}
              title="Sign in for personalized recommendations"
              description="Recommendations draw strictly from your borrowing history, saved papers, search history, declared interests, and preferred domains."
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

              {/* Domain Preferences */}
              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">
                      <Heart size={16} color="var(--color-ai)" />
                      Preferred Knowledge Domains
                    </h2>
                    <p className="section-subtitle">Select academic domains to boost matching books and papers.</p>
                  </div>
                  <select className="select-control" value={recsDomainFilter} onChange={(e) => setRecsDomainFilter(e.target.value)}>
                    <option value="">All Domains</option>
                    {knowledgeDomains.map((d) => (
                      <option key={d.domain_id} value={d.domain_id}>{d.domain_name}</option>
                    ))}
                  </select>
                </div>
                <div className="filter-chips">
                  {knowledgeDomains.map((d) => {
                    const active = prefDomainIds.has(d.domain_id);
                    return (
                      <button
                        key={d.domain_id}
                        type="button"
                        className="chip-btn"
                        style={active ? { background: 'var(--color-ai-subtle)', color: 'var(--color-ai)', borderColor: 'var(--color-ai-border)', fontWeight: 600 } : undefined}
                        onClick={() => handleToggleDomainPref(d.domain_id)}
                      >
                        {active ? '✓ ' : '+ '}{d.domain_name}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Declared Interests */}
              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Declared Research Interests</h2>
                    {recsPayload?.signals_used && (
                      <p className="section-subtitle">
                        Active signals: {recsPayload.signals_used.declared_interests} interests · {recsPayload.signals_used.borrow_history_count} borrows · {recsPayload.signals_used.saved_or_viewed_papers} paper interactions · {recsPayload.signals_used.search_history_count} searches · {recsPayload.signals_used.preferred_domains} preferred domains
                      </p>
                    )}
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={loadRecommendationsAndInterests} disabled={recsLoading}>
                    <RefreshCw size={13} /> Refresh
                  </button>
                </div>

                <form onSubmit={handleAddInterest} className="search-row" style={{ marginBottom: '14px' }}>
                  <input type="text" className="form-control" style={{ flex: 1, minWidth: '200px', height: '38px' }} placeholder="Topic (e.g. Graph Neural Networks)" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} required />
                  <input type="text" className="form-control" style={{ flex: 1, minWidth: '200px', height: '38px' }} placeholder="Optional keywords" value={newKeywords} onChange={(e) => setNewKeywords(e.target.value)} />
                  <button type="submit" className="btn btn-ai" disabled={savingInterest}>
                    <Plus size={15} /> {savingInterest ? 'Saving...' : 'Add Interest'}
                  </button>
                </form>

                {interests.length > 0 && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {interests.map((item) => (
                      <div key={item.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '5px 10px', borderRadius: 'var(--radius-md)', background: 'var(--color-ai-subtle)', border: '1px solid var(--color-ai-border)', fontSize: '0.82rem' }}>
                        <span style={{ fontWeight: 600, color: 'var(--color-ai)' }}>{item.topic}</span>
                        {item.keywords && <span style={{ color: 'var(--text-secondary)' }}>({item.keywords})</span>}
                        <button type="button" onClick={() => handleDeleteInterest(item.id)} aria-label={`Remove ${item.topic}`} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px', display: 'inline-flex' }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {recsLoading ? (
                <LoadingState message="Computing domain-aware recommendations..." />
              ) : recommendations.length === 0 ? (
                <EmptyState icon={Compass} title="No recommendations returned" description="Select a preferred domain or add an interest above." />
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
                              <StatusBadge status="SCORE" tone="ai" label={`${(rec.score * 100).toFixed(0)}% Match`} />
                            )}
                          </div>
                          {rec.domain && (
                            <span className="keyword-tag" style={{ alignSelf: 'flex-start' }}>{rec.domain}</span>
                          )}
                          <h3 className="paper-title">{displayTitle}</h3>
                          <p className="paper-abstract">{rec.description}</p>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
                          {rec.reason && <div style={{ fontSize: '0.8rem', color: 'var(--color-ai)' }}>{rec.reason}</div>}
                          <button type="button" className="btn btn-secondary btn-sm" style={{ width: '100%' }} onClick={() => (isPaper ? onOpenPaperDetail(rec.item_id) : onOpenBookDetail(rec.item_id))}>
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

      {/* ================= TAB 5: ADVANCED DISCOVERY (M9) ================= */}
      {subTab === 'advanced' && (
        <AdvancedDiscoveryPanel
          domains={knowledgeDomains}
          onOpenPaperDetail={onOpenPaperDetail}
          onOpenBookDetail={onOpenBookDetail}
        />
      )}

      {/* ================= TAB 6: EXTRACTED KEYWORDS & TOPICS ================= */}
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
                    <p className="section-subtitle">Extracted by PyMuPDF ingestion from uploaded full-text PDFs</p>
                  </div>
                </div>
                {metadataSummary.keywords.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>No automated PDF keywords extracted yet.</p>
                ) : (
                  <div className="filter-chips">
                    {metadataSummary.keywords.map(([kw, count]) => (
                      <button
                        key={kw}
                        type="button"
                        className="chip-btn"
                        onClick={() => {
                          setSubTab('unified');
                          setUQuery(kw);
                          handleUnifiedSearch(kw, 1);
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
                    <p className="section-subtitle">Distinguishes curated repository topics from auto-assigned ingestion tags</p>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div>
                    <div style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '6px' }}>
                      Curated Repository Topics
                    </div>
                    {metadataSummary.curatedTopics.length === 0 ? (
                      <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No curated paper-topic links assigned in database.</span>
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
                      <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>None recorded yet.</span>
                    ) : (
                      <div className="filter-chips">
                        {metadataSummary.extractedTopics.map(([tp, count]) => (
                          <button
                            key={tp}
                            type="button"
                            className="chip-btn"
                            onClick={() => {
                              setSubTab('unified');
                              setUQuery(tp);
                              handleUnifiedSearch(tp, 1);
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
