import React, { useState } from 'react';
import { semanticSearch, recordPaperInteraction, getPaperDetail, getPaperDownloadUrl } from '../api';

export default function SemanticSearchView({ user, onOpenAuth }) {
  const [query, setQuery] = useState('');
  const [yearMin, setYearMin] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedPaper, setSelectedPaper] = useState(null);
  const [actionMsg, setActionMsg] = useState('');

  const suggestedQueries = [
    "How does CNN detect plant diseases from leaf images?",
    "Vision Transformers for medical image segmentation",
    "Federated learning for privacy-preserving medical imaging",
    "Self-supervised speech recognition in noisy environments",
    "Diffusion models for high-resolution image synthesis"
  ];

  const handleSearch = async (searchQuery) => {
    const q = searchQuery || query;
    if (!q.trim()) return;

    setLoading(true);
    setError('');
    setActionMsg('');

    try {
      const data = await semanticSearch(q, {
        year_min: yearMin ? parseInt(yearMin) : undefined,
        limit: 8
      });
      setResults(data);
    } catch (err) {
      setError(err.message || 'Failed to fetch semantic search results.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDetail = async (paperId) => {
    try {
      const detail = await getPaperDetail(paperId);
      setSelectedPaper(detail);
      if (user) recordPaperInteraction(paperId, 'VIEW').catch(() => {});
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSave = async (paperId) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    try {
      const res = await recordPaperInteraction(paperId, 'SAVE');
      setActionMsg(res.message);
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div>
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <h2 style={{ fontSize: '2.4rem', margin: '0 0 10px 0', background: 'var(--accent-gradient)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
          AI Semantic Research Discovery
        </h2>
        <p style={{ color: 'var(--text-secondary)', maxWidth: '650px', margin: '0 auto', fontSize: '1.05rem' }}>
          Query across 100+ research papers using natural language. Powered by 384-dimensional dense vector embeddings and cosine similarity scoring.
        </p>
      </div>

      {actionMsg && (
        <div className="alert-banner alert-success">
          <span>{actionMsg}</span>
          <button onClick={() => setActionMsg('')} style={{ background: 'transparent', border: 'none', color: '#6ee7b7', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* Main Search Input Form */}
      <form onSubmit={(e) => { e.preventDefault(); handleSearch(); }} className="search-container" style={{ maxWidth: '850px', margin: '0 auto 20px auto' }}>
        <input 
          type="text" 
          className="search-input"
          placeholder="Ask a scientific question or concept... (e.g. How does CNN detect plant diseases?)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="search-btn" disabled={loading}>
          {loading ? 'Embedding & Searching...' : 'Semantic Search'}
        </button>
      </form>

      {/* Suggested Search Prompts */}
      <div style={{ maxWidth: '850px', margin: '0 auto 36px auto', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>💡 Try asking:</span>
        {suggestedQueries.map((prompt, idx) => (
          <button
            key={idx}
            type="button"
            className="filter-pill"
            style={{ fontSize: '0.78rem' }}
            onClick={() => {
              setQuery(prompt);
              handleSearch(prompt);
            }}
          >
            {prompt}
          </button>
        ))}
      </div>

      {error && <div className="alert-banner alert-error" style={{ maxWidth: '850px', margin: '0 auto 24px auto' }}>{error}</div>}

      {/* Results Grid */}
      <div className="grid-container">
        {results.map((result, idx) => (
          <div key={idx} className="card glass-panel">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span className="similarity-badge">
                  {(result.similarity_score * 100).toFixed(1)}% Match
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Published {result.paper.year}
                </span>
              </div>
              <h3 style={{ margin: '0 0 10px 0', fontSize: '1.2rem', color: '#f8fafc' }}>
                {result.paper.title}
              </h3>
              <p style={{ fontSize: '0.92rem', lineHeight: '1.6', color: 'var(--text-secondary)', margin: '0 0 16px 0' }}>
                {result.paper.abstract ? result.paper.abstract.substring(0, 200) + '...' : ''}
              </p>
            </div>

            <div style={{ display: 'flex', gap: '8px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <button
                className="btn-secondary"
                style={{ flex: 1, fontSize: '0.85rem' }}
                onClick={() => handleOpenDetail(result.paper.id)}
              >
                Inspect Paper & AI Similar
              </button>
              <button
                className="btn-secondary"
                style={{ fontSize: '0.85rem', padding: '8px 12px' }}
                title="Bookmark to My Library"
                onClick={() => handleSave(result.paper.id)}
              >
                ⭐ Save
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Initial Welcome State */}
      {results.length === 0 && !loading && !error && (
        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', marginTop: '40px' }}>
          <div className="glass-panel" style={{ display: 'inline-block', maxWidth: '600px', padding: '40px' }}>
            <h3 style={{ marginTop: 0, color: '#f8fafc' }}>Discover Scientific Insights by Meaning</h3>
            <p style={{ lineHeight: '1.6', fontSize: '0.95rem' }}>
              Unlike keyword match, LibraAI's dense vector semantic search understands the contextual scientific concepts behind your queries.
            </p>
          </div>
        </div>
      )}

      {/* Paper Detail Modal */}
      {selectedPaper && (
        <div className="modal-overlay" onClick={() => setSelectedPaper(null)}>
          <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedPaper(null)}>&times;</button>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
              <span className="badge" style={{ background: 'rgba(59,130,246,0.2)', color: '#60a5fa' }}>
                {selectedPaper.access_level || 'PUBLIC'}
              </span>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginLeft: 'auto' }}>
                Year {selectedPaper.year}
              </span>
            </div>
            <h2 style={{ marginTop: 0, fontSize: '1.4rem' }}>{selectedPaper.title}</h2>
            {selectedPaper.doi && <div style={{ color: '#93c5fd', fontFamily: 'monospace', fontSize: '0.85rem', marginBottom: '14px' }}>DOI: {selectedPaper.doi}</div>}
            
            <p style={{ color: 'var(--text-secondary)', lineHeight: '1.6', fontSize: '0.95rem', marginBottom: '20px' }}>
              {selectedPaper.abstract}
            </p>

            {selectedPaper.similar_papers?.length > 0 && (
              <div style={{ marginBottom: '20px', background: 'rgba(255,255,255,0.02)', padding: '14px', borderRadius: '10px' }}>
                <h4 style={{ margin: '0 0 10px 0', color: '#93c5fd' }}>Related Publications by Vector Similarity:</h4>
                {selectedPaper.similar_papers.map((sp) => (
                  <div key={sp.id} style={{ padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{sp.title}</span>
                      <span className="similarity-badge" style={{ margin: 0 }}>{(sp.similarity_score * 100).toFixed(0)}% Match</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button className="btn-secondary" onClick={() => handleSave(selectedPaper.id)}>
                ⭐ Save Bookmark
              </button>
              {selectedPaper.document_url && (
                <a
                  href={selectedPaper.document_url.startsWith('http') ? selectedPaper.document_url : getPaperDownloadUrl(selectedPaper.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary"
                  style={{ textDecoration: 'none', display: 'inline-block' }}
                >
                  Access Document PDF ↗
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
