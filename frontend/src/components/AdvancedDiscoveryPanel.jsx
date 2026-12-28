import React, { useState, useEffect } from 'react';
import { GitCompare, Network, MessageSquareQuote, Info, FileText, BookOpen, Send } from 'lucide-react';
import StatusBadge from './ui/StatusBadge';
import { LoadingState, ErrorState, EmptyState } from './ui/StateFeedback';
import {
  getPapers,
  comparePapers,
  getKnowledgeGraph,
  askResearchAssistant
} from '../api';
import { formatPaperTitle } from '../utils/formatters';

export default function AdvancedDiscoveryPanel({
  domains = [],
  onOpenPaperDetail,
  onOpenBookDetail
}) {
  const [tool, setTool] = useState('compare'); // 'compare' | 'graph' | 'assistant'

  // Paper list & comparison state
  const [papers, setPapers] = useState([]);
  const [paperA, setPaperA] = useState('');
  const [paperB, setPaperB] = useState('');
  const [comparison, setComparison] = useState(null);
  const [cmpLoading, setCmpLoading] = useState(false);
  const [cmpError, setCmpError] = useState('');

  useEffect(() => {
    getPapers({ limit: 120 }).then((p) => {
      const list = p || [];
      setPapers(list);
      if (list.length >= 2) {
        setPaperA((prev) => prev || String(list[0].id));
        setPaperB((prev) => prev || String(list[1].id));
      }
    }).catch(() => {});
  }, []);

  // Knowledge Graph state
  const [graphDomainId, setGraphDomainId] = useState('');
  const [graphData, setGraphData] = useState(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphError, setGraphError] = useState('');
  const [selectedNode, setSelectedNode] = useState(null);

  // Assistant state
  const [question, setQuestion] = useState('');
  const [asstDomainId, setAsstDomainId] = useState('');
  const [assistantRes, setAssistantRes] = useState(null);
  const [asstLoading, setAsstLoading] = useState(false);
  const [asstError, setAsstError] = useState('');

  const handleCompare = async (e) => {
    e.preventDefault();
    if (!paperA || !paperB) return;
    setCmpLoading(true);
    setCmpError('');
    try {
      const res = await comparePapers(Number(paperA), Number(paperB));
      setComparison(res);
    } catch (err) {
      setCmpError(err.message || 'Comparison failed.');
    } finally {
      setCmpLoading(false);
    }
  };

  const loadGraph = async (domId = graphDomainId) => {
    setGraphLoading(true);
    setGraphError('');
    setSelectedNode(null);
    try {
      const res = await getKnowledgeGraph({
        domain_id: domId ? Number(domId) : undefined,
        max_papers: 14
      });
      setGraphData(res);
    } catch (err) {
      setGraphError(err.message || 'Unable to load knowledge graph.');
    } finally {
      setGraphLoading(false);
    }
  };

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsstLoading(true);
    setAsstError('');
    try {
      const res = await askResearchAssistant({
        question: question.trim(),
        domain_id: asstDomainId ? Number(asstDomainId) : undefined,
        top_k: 4
      });
      setAssistantRes(res);
    } catch (err) {
      setAsstError(err.message || 'Research assistant query failed.');
    } finally {
      setAsstLoading(false);
    }
  };

  // Compute clean radial layout coordinates for SVG graph
  const buildLayout = (nodes = []) => {
    const cx = 360;
    const cy = 220;
    const coords = new Map();
    const groups = { DOMAIN: [], BOOK: [], PAPER: [], AUTHOR: [], TOPIC: [] };
    nodes.forEach((n) => (groups[n.type] || groups.TOPIC).push(n));

    const placeRing = (items, rx, ry, offset = 0) => {
      items.forEach((n, idx) => {
        const angle = offset + (2 * Math.PI * idx) / Math.max(items.length, 1);
        coords.set(n.id, { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) });
      });
    };
    placeRing(groups.DOMAIN, groups.DOMAIN.length === 1 ? 0 : 75, groups.DOMAIN.length === 1 ? 0 : 50);
    placeRing(groups.BOOK, 145, 95, 0.3);
    placeRing(groups.PAPER, 215, 140, 0.1);
    placeRing(groups.AUTHOR, 300, 185, 0.5);
    placeRing(groups.TOPIC, 120, 150, 1.1);
    return coords;
  };

  const nodeColor = (type) => {
    if (type === 'DOMAIN') return '#142B45';
    if (type === 'BOOK') return '#8C6316';
    if (type === 'PAPER') return '#287C78';
    if (type === 'TOPIC') return '#4A78B0';
    return '#6C7888';
  };

  const layout = graphData ? buildLayout(graphData.nodes) : new Map();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="segmented-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tool === 'compare'}
          className={`segmented-tab ${tool === 'compare' ? 'active' : ''}`}
          onClick={() => setTool('compare')}
        >
          <GitCompare size={15} />
          Compare Papers
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tool === 'graph'}
          className={`segmented-tab ${tool === 'graph' ? 'active' : ''}`}
          onClick={() => {
            setTool('graph');
            if (!graphData) loadGraph(graphDomainId);
          }}
        >
          <Network size={15} />
          Knowledge Graph
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tool === 'assistant'}
          className={`segmented-tab ${tool === 'assistant' ? 'active' : ''}`}
          onClick={() => setTool('assistant')}
        >
          <MessageSquareQuote size={15} />
          Research Assistant
        </button>
      </div>

      {/* ================= PAPER COMPARISON ================= */}
      {tool === 'compare' && (
        <section className="surface-card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Grounded Research Paper Comparison</h2>
              <p className="section-subtitle">
                Extracts objective, methodology, dataset, findings, and limitation cues directly from stored text.
              </p>
            </div>
          </div>

          <form onSubmit={handleCompare} className="form-grid-2" style={{ alignItems: 'end', marginBottom: '16px' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="cmp-a">Paper A</label>
              <select id="cmp-a" className="form-control" value={paperA} onChange={(e) => setPaperA(e.target.value)}>
                {papers.map((p) => (
                  <option key={p.id} value={p.id}>#{p.id} · {formatPaperTitle(p.title).display.slice(0, 70)} ({p.year})</option>
                ))}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" htmlFor="cmp-b">Paper B</label>
              <select id="cmp-b" className="form-control" value={paperB} onChange={(e) => setPaperB(e.target.value)}>
                {papers.map((p) => (
                  <option key={p.id} value={p.id}>#{p.id} · {formatPaperTitle(p.title).display.slice(0, 70)} ({p.year})</option>
                ))}
              </select>
            </div>
            <div>
              <button type="submit" className="btn btn-primary" disabled={cmpLoading || !paperA || !paperB}>
                <GitCompare size={15} />
                {cmpLoading ? 'Comparing...' : 'Compare Papers'}
              </button>
            </div>
          </form>

          {cmpError && <ErrorState message={cmpError} />}

          {comparison && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="alert-banner alert-info">
                <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '0.82rem' }}>
                  <Info size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <span>{comparison.disclaimer}</span>
                </div>
              </div>

              <div className="surface-card surface-card-compact" style={{ background: 'var(--bg-surface-subtle)' }}>
                <div className="meta-kv-label" style={{ marginBottom: '6px' }}>Analytical Summary (Computed from DB Metadata &amp; Vectors)</div>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.88rem' }}>
                  {comparison.analytical_summary.semantic_similarity !== null && (
                    <StatusBadge
                      status="SIM"
                      tone="ai"
                      label={`${(comparison.analytical_summary.semantic_similarity * 100).toFixed(1)}% cosine similarity`}
                    />
                  )}
                  <StatusBadge status="YEAR" tone="neutral" label={`${comparison.analytical_summary.year_gap} year gap`} />
                  <span>{comparison.analytical_summary.note}</span>
                </div>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: '160px' }}>Dimension (Extracted Fact)</th>
                      <th>{formatPaperTitle(comparison.paper_a.title).display} ({comparison.paper_a.year})</th>
                      <th>{formatPaperTitle(comparison.paper_b.title).display} ({comparison.paper_b.year})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {['objective', 'methodology', 'dataset', 'findings', 'limitations'].map((dim) => (
                      <tr key={dim}>
                        <td style={{ fontWeight: 600, textTransform: 'capitalize' }}>{dim}</td>
                        <td style={{ fontSize: '0.84rem', color: comparison.paper_a.extracted_facts[dim] ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                          {comparison.paper_a.extracted_facts[dim] || 'Not explicitly stated in stored abstract/text.'}
                        </td>
                        <td style={{ fontSize: '0.84rem', color: comparison.paper_b.extracted_facts[dim] ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                          {comparison.paper_b.extracted_facts[dim] || 'Not explicitly stated in stored abstract/text.'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================= KNOWLEDGE GRAPH ================= */}
      {tool === 'graph' && (
        <section className="surface-card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Database-Backed Research Knowledge Graph</h2>
              <p className="section-subtitle">
                Connects domains, books, research papers, authors, and topics strictly from real database relationships.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <select
                aria-label="Filter graph by domain"
                className="select-control"
                value={graphDomainId}
                onChange={(e) => {
                  setGraphDomainId(e.target.value);
                  loadGraph(e.target.value);
                }}
              >
                <option value="">All Active Domains</option>
                {domains.map((d) => (
                  <option key={d.domain_id} value={d.domain_id}>{d.domain_name}</option>
                ))}
              </select>
            </div>
          </div>

          {graphLoading ? (
            <LoadingState message="Loading relationship graph from database..." />
          ) : graphError ? (
            <ErrorState message={graphError} onRetry={() => loadGraph()} />
          ) : !graphData || graphData.nodes.length === 0 ? (
            <EmptyState icon={Network} title="No relationships found" description="Try selecting another domain or mapping resources first." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                <span><strong>{graphData.node_count}</strong> nodes</span>
                <span><strong>{graphData.edge_count}</strong> edges</span>
                {['DOMAIN', 'BOOK', 'PAPER', 'AUTHOR', 'TOPIC'].map((t) => (
                  <span key={t} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: nodeColor(t), display: 'inline-block' }} />
                    {t}
                  </span>
                ))}
              </div>

              <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--bg-surface-subtle)', overflow: 'hidden' }}>
                <svg viewBox="0 0 720 440" style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Research knowledge graph">
                  {graphData.edges.map((e, i) => {
                    const s = layout.get(e.source);
                    const t = layout.get(e.target);
                    if (!s || !t) return null;
                    return (
                      <line
                        key={i}
                        x1={s.x}
                        y1={s.y}
                        x2={t.x}
                        y2={t.y}
                        stroke="var(--border-strong)"
                        strokeWidth={e.relation === 'IN_DOMAIN' ? 1.4 : 0.9}
                        opacity={0.7}
                      />
                    );
                  })}
                  {graphData.nodes.map((n) => {
                    const pos = layout.get(n.id);
                    if (!pos) return null;
                    const r = n.type === 'DOMAIN' ? 13 : n.type === 'BOOK' ? 9 : n.type === 'PAPER' ? 7 : 5;
                    const isSel = selectedNode?.id === n.id;
                    return (
                      <g
                        key={n.id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSelectedNode(n)}
                      >
                        <circle
                          cx={pos.x}
                          cy={pos.y}
                          r={isSel ? r + 3 : r}
                          fill={nodeColor(n.type)}
                          stroke={isSel ? '#D9A441' : '#FFFFFF'}
                          strokeWidth={isSel ? 2.5 : 1.2}
                        />
                        {(n.type === 'DOMAIN' || isSel) && (
                          <text
                            x={pos.x}
                            y={pos.y - r - 5}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="600"
                            fill="var(--text-primary)"
                          >
                            {n.label.slice(0, 24)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {selectedNode && (
                <div className="surface-card surface-card-compact" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '3px' }}>
                      <StatusBadge status="NODE" tone="primary" label={selectedNode.type} />
                      {selectedNode.year && <span className="paper-year">{selectedNode.year}</span>}
                    </div>
                    <div style={{ fontWeight: 600 }}>{selectedNode.label}</div>
                  </div>
                  {selectedNode.type === 'BOOK' && selectedNode.entity_id && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenBookDetail(selectedNode.entity_id)}>
                      <BookOpen size={13} /> Open Book
                    </button>
                  )}
                  {selectedNode.type === 'PAPER' && selectedNode.entity_id && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenPaperDetail(selectedNode.entity_id)}>
                      <FileText size={13} /> Open Paper
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ================= GROUNDED RESEARCH ASSISTANT ================= */}
      {tool === 'assistant' && (
        <section className="surface-card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Grounded Research Assistant</h2>
              <p className="section-subtitle">
                Retrieves verbatim passages and source references from accessible papers without fabricating citations.
              </p>
            </div>
          </div>

          <form onSubmit={handleAsk} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '16px' }}>
            <input
              type="text"
              className="form-control"
              style={{ flex: 1, minWidth: '240px' }}
              placeholder="Ask a question about the accessible research repository..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              required
              minLength={3}
            />
            <select
              aria-label="Restrict assistant to domain"
              className="select-control"
              value={asstDomainId}
              onChange={(e) => setAsstDomainId(e.target.value)}
            >
              <option value="">All Domains</option>
              {domains.map((d) => (
                <option key={d.domain_id} value={d.domain_id}>{d.domain_name}</option>
              ))}
            </select>
            <button type="submit" className="btn btn-ai" disabled={asstLoading}>
              <Send size={14} />
              {asstLoading ? 'Retrieving...' : 'Ask Assistant'}
            </button>
          </form>

          {asstError && <ErrorState message={asstError} />}

          {assistantRes && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="alert-banner alert-info">
                <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '0.84rem' }}>
                  <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: '2px' }}>
                      Mode: {assistantRes.mode === 'grounded_rag'
                        ? `Grounded RAG Synthesis (${assistantRes.llm_provider || 'LLM'})`
                        : `Extractive Passage Retrieval ${assistantRes.llm_configured ? '(fallback)' : '(no external LLM configured)'}`}
                    </div>
                    <div>{assistantRes.answer}</div>
                  </div>
                </div>
              </div>

              {assistantRes.citations.map((c) => (
                <article key={c.paper_id} className="paper-card" style={{ background: 'var(--bg-surface-subtle)' }}>
                  <div className="paper-card-top">
                    <div className="paper-badges-group">
                      <StatusBadge
                        status="SOURCE"
                        tone="ai"
                        label={c.source_type === 'local_pdf' || c.source_type === 'r2_pdf' ? `PDF Page ${c.page}` : 'Stored Abstract'}
                      />
                      <StatusBadge status="SIM" tone="neutral" label={`${(c.similarity_score * 100).toFixed(1)}% similarity`} />
                    </div>
                    <span className="paper-year">{c.year}</span>
                  </div>
                  <h3 className="paper-title">{formatPaperTitle(c.title).display}</h3>
                  <blockquote style={{ margin: '6px 0', paddingLeft: '12px', borderLeft: '3px solid var(--color-ai)', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    {c.passage}
                  </blockquote>
                  <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onOpenPaperDetail(c.paper_id)}>
                    <FileText size={13} /> Inspect Source Paper #{c.paper_id}
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
