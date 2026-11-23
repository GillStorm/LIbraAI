import React, { useState, useEffect } from 'react';
import { getPapers, getPaperDetail, recordPaperInteraction, getPaperDownloadUrl } from '../api';

export default function ResearchRepositoryView({ user, onOpenAuth }) {
  const [papers, setPapers] = useState([]);
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedPaper, setSelectedPaper] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  const fetchPapers = async () => {
    setLoading(true);
    try {
      const data = await getPapers({ search, year: yearFilter });
      setPapers(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPapers();
  }, [yearFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchPapers();
  };

  const handleOpenDetail = async (paperId) => {
    setModalLoading(true);
    setActionMsg('');
    setActionError('');
    try {
      const detail = await getPaperDetail(paperId);
      setSelectedPaper(detail);
      // Auto-record VIEW interaction if logged in
      if (user) {
        recordPaperInteraction(paperId, 'VIEW').catch(() => {});
      }
    } catch (err) {
      alert(err.message);
    } finally {
      setModalLoading(false);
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
      setActionError(err.message);
    }
  };

  const handleDownload = (paper) => {
    if (paper.access_level === 'RESTRICTED' && (!user || (user.role !== 'faculty' && user.role !== 'librarian' && user.role !== 'admin'))) {
      alert('Access Restricted: This document requires Faculty or Librarian authorization.');
      return;
    }
    if (paper.access_level === 'CAMPUS_ONLY' && !user) {
      onOpenAuth();
      return;
    }
    if (paper.document_url && paper.document_url.startsWith('http')) {
      window.open(paper.document_url, '_blank');
    } else {
      window.open(getPaperDownloadUrl(paper.id), '_blank');
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '1.8rem', margin: '0 0 6px 0' }}>Research Repository & Preprints</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          100+ peer-reviewed deep learning and AI publications with automated 384D vector semantic indexing and similarity linking.
        </p>
      </div>

      {actionMsg && (
        <div className="alert-banner alert-success">
          <span>{actionMsg}</span>
          <button onClick={() => setActionMsg('')} style={{ background: 'transparent', border: 'none', color: '#6ee7b7', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {actionError && (
        <div className="alert-banner alert-error">
          <span>{actionError}</span>
          <button onClick={() => setActionError('')} style={{ background: 'transparent', border: 'none', color: '#fca5a5', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* Search & Filter Form */}
      <form onSubmit={handleSearchSubmit} className="search-container">
        <input
          type="text"
          className="search-input"
          placeholder="Filter research publications by title, keyword, or abstract..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="form-control"
          style={{ width: 'auto', borderRadius: '28px', padding: '0 18px', background: 'rgba(15,23,42,0.8)' }}
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
        >
          <option value="">All Years</option>
          <option value="2026">2026</option>
          <option value="2025">2025</option>
          <option value="2024">2024</option>
          <option value="2023">2023</option>
        </select>
        <button type="submit" className="search-btn">Filter</button>
      </form>

      {/* Papers Grid */}
      {loading ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '40px' }}>Loading research repository...</div>
      ) : papers.length === 0 ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
          No publications found. Try adjusting your search query.
        </div>
      ) : (
        <div className="grid-container">
          {papers.map((p) => (
            <div key={p.id} className="card glass-panel">
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span className="badge" style={{ background: 'rgba(59,130,246,0.2)', color: '#60a5fa' }}>
                    {p.access_level || 'PUBLIC'}
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Published {p.year}
                  </span>
                </div>

                <h3 style={{ margin: '0 0 10px 0', fontSize: '1.15rem', color: '#f8fafc', lineHeight: '1.4' }}>
                  {p.title}
                </h3>

                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: '1.6', margin: '0 0 16px 0' }}>
                  {p.abstract ? p.abstract.substring(0, 180) + '...' : 'No abstract preview available.'}
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <button
                  className="btn-secondary"
                  style={{ flex: 1, fontSize: '0.85rem' }}
                  onClick={() => handleOpenDetail(p.id)}
                >
                  Full Details & AI Similar
                </button>
                <button
                  className="btn-secondary"
                  style={{ fontSize: '0.85rem', padding: '8px 12px' }}
                  title="Bookmark to My Library"
                  onClick={() => handleSave(p.id)}
                >
                  ⭐ Save
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Paper Detail & Vector Similar Papers Modal */}
      {selectedPaper && (
        <div className="modal-overlay" onClick={() => setSelectedPaper(null)}>
          <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedPaper(null)}>&times;</button>
            
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
              <span className="badge" style={{ background: 'rgba(59,130,246,0.2)', color: '#60a5fa' }}>
                {selectedPaper.access_level}
              </span>
              <span className="badge" style={{ background: 'rgba(139,92,246,0.2)', color: '#c084fc' }}>
                {selectedPaper.type || 'Conference Paper'}
              </span>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginLeft: 'auto' }}>
                Year {selectedPaper.year}
              </span>
            </div>

            <h2 style={{ marginTop: 0, fontSize: '1.4rem', lineHeight: '1.4' }}>{selectedPaper.title}</h2>
            {selectedPaper.doi && (
              <p style={{ color: '#93c5fd', fontFamily: 'monospace', fontSize: '0.85rem', margin: '0 0 16px 0' }}>
                DOI: {selectedPaper.doi}
              </p>
            )}

            <div style={{ marginBottom: '20px' }}>
              <h4 style={{ margin: '0 0 6px 0', color: 'var(--text-primary)' }}>Abstract</h4>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: '1.6', margin: 0 }}>
                {selectedPaper.abstract}
              </p>
            </div>

            {selectedPaper.keywords?.length > 0 && (
              <div style={{ marginBottom: '24px' }}>
                <h4 style={{ margin: '0 0 8px 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Extracted Research Keywords</h4>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {selectedPaper.keywords.map((kw, i) => (
                    <span key={i} className="filter-pill" style={{ fontSize: '0.78rem', padding: '3px 10px' }}>
                      #{kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* AI Vector Similar Papers */}
            {selectedPaper.similar_papers?.length > 0 && (
              <div style={{ marginBottom: '24px', background: 'rgba(255,255,255,0.02)', padding: '16px', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)' }}>
                <h4 style={{ margin: '0 0 10px 0', fontSize: '1rem', color: '#93c5fd' }}>
                  🔗 Top Semantically Related Papers (Vector Cosine Similarity)
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {selectedPaper.similar_papers.map((sp) => (
                    <div 
                      key={sp.id} 
                      style={{ padding: '10px', background: 'rgba(30,41,59,0.7)', borderRadius: '8px', cursor: 'pointer', transition: 'background 0.2s' }}
                      onClick={() => handleOpenDetail(sp.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.9rem', color: '#f8fafc' }}>{sp.title}</span>
                        <span className="similarity-badge" style={{ margin: 0, padding: '2px 8px' }}>
                          {(sp.similarity_score * 100).toFixed(1)}% Match
                        </span>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {sp.abstract}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <button className="btn-secondary" onClick={() => handleSave(selectedPaper.id)}>
                ⭐ Bookmark Paper
              </button>
              <button className="btn-primary" onClick={() => handleDownload(selectedPaper)}>
                📥 Access Full PDF Document
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
