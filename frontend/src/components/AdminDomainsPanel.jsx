import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Check, X, Archive, BarChart3 } from 'lucide-react';
import StatusBadge from './ui/StatusBadge';
import { LoadingState, EmptyState, AlertBanner } from './ui/StateFeedback';
import {
  getKnowledgeDomains,
  createKnowledgeDomain,
  archiveKnowledgeDomain,
  getDomainReviewQueue,
  assignBookToDomain,
  assignPaperToDomain,
  updateBookDomainMapping,
  updatePaperDomainMapping,
  getDomainAnalytics
} from '../api';
import { formatPaperTitle } from '../utils/formatters';

export default function AdminDomainsPanel() {
  const [domains, setDomains] = useState([]);
  const [reviewQueue, setReviewQueue] = useState({ mappings: [], unmapped_books: [], unmapped_papers: [] });
  const [domainAnalytics, setDomainAnalytics] = useState(null);
  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create domain form
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  // Manual assign unmapped resource state
  const [assignDomainByKey, setAssignDomainByKey] = useState({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [doms, rq, da] = await Promise.all([
        getKnowledgeDomains({ include_inactive: true }),
        getDomainReviewQueue({ review_status: statusFilter, limit: 120 }),
        getDomainAnalytics()
      ]);
      setDomains(doms || []);
      setReviewQueue(rq || { mappings: [], unmapped_books: [], unmapped_papers: [] });
      setDomainAnalytics(da || null);
    } catch (err) {
      setError(err.message || 'Failed to load domain management console.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => { loadAll(); }, 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  const handleCreateDomain = async (e) => {
    e.preventDefault();
    setNotice('');
    setError('');
    try {
      const res = await createKnowledgeDomain({
        domain_name: newName.trim(),
        description: newDesc.trim() || null
      });
      setNotice(`Created domain "${res.domain_name}".`);
      setNewName('');
      setNewDesc('');
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not create domain.');
    }
  };

  const handleArchiveDomain = async (d) => {
    setNotice('');
    setError('');
    try {
      await archiveKnowledgeDomain(d.domain_id);
      setNotice(`Archived domain "${d.domain_name}".`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not archive domain.');
    }
  };

  const handleReviewAction = async (mapping, nextStatus) => {
    setNotice('');
    setError('');
    try {
      if (mapping.resource_type === 'BOOK') {
        await updateBookDomainMapping(mapping.domain_id, mapping.resource_id, { review_status: nextStatus });
      } else {
        await updatePaperDomainMapping(mapping.domain_id, mapping.resource_id, { review_status: nextStatus });
      }
      setNotice(`Marked ${mapping.resource_type} #${mapping.resource_id} → ${mapping.domain_name} as ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not update mapping status.');
    }
  };

  const handleAssignUnmapped = async (type, id) => {
    const key = `${type}-${id}`;
    const targetDomainId = assignDomainByKey[key];
    if (!targetDomainId) return;
    setNotice('');
    setError('');
    try {
      if (type === 'BOOK') {
        await assignBookToDomain(Number(targetDomainId), { book_id: id, relevance_score: 0.9, review_status: 'APPROVED' });
      } else {
        await assignPaperToDomain(Number(targetDomainId), { paper_id: id, relevance_score: 0.9, review_status: 'APPROVED' });
      }
      setNotice(`Assigned ${type} #${id} manually and marked APPROVED.`);
      await loadAll();
    } catch (err) {
      setError(err.message || 'Could not assign domain.');
    }
  };

  const activeDomains = domains.filter((d) => d.status === 'ACTIVE');

  if (loading) {
    return <LoadingState message="Loading domain taxonomy, review queue, and analytics..." />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <AlertBanner type="success" message={notice} onDismiss={() => setNotice('')} />
      <AlertBanner type="error" message={error} onDismiss={() => setError('')} />

      {/* Create Domain + Taxonomy Table */}
      <div className="dashboard-split" style={{ marginBottom: 0, alignItems: 'start' }}>
        <section className="surface-card">
          <h2 className="section-title" style={{ marginBottom: '12px' }}>Create Knowledge Domain</h2>
          <form onSubmit={handleCreateDomain}>
            <div className="form-group">
              <label className="form-label" htmlFor="dom-name-input">Domain Name *</label>
              <input
                id="dom-name-input"
                type="text"
                required
                className="form-control"
                placeholder="e.g. Algorithms & Complexity"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="dom-desc-input">Description</label>
              <textarea
                id="dom-desc-input"
                className="form-control"
                rows="3"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> Create Domain
            </button>
          </form>
        </section>

        <section className="surface-card">
          <h2 className="section-title" style={{ marginBottom: '12px' }}>Domain Taxonomy ({domains.length})</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Domain</th>
                  <th>Books / Papers</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {domains.map((d) => (
                  <tr key={d.domain_id}>
                    <td style={{ fontWeight: 600 }}>{d.domain_name}</td>
                    <td>{d.book_count} / {d.paper_count}</td>
                    <td><StatusBadge status={d.status === 'ACTIVE' ? 'AVAILABLE' : 'CANCELLED'} label={d.status} /></td>
                    <td>
                      {d.status === 'ACTIVE' ? (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleArchiveDomain(d)}>
                          <Archive size={13} /> Archive
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Archived</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Unmapped Resources Queue */}
      <section className="surface-card">
        <h2 className="section-title" style={{ marginBottom: '8px' }}>
          Unmapped Resources ({reviewQueue.unmapped_books.length + reviewQueue.unmapped_papers.length})
        </h2>
        <p className="section-subtitle" style={{ marginBottom: '12px' }}>
          Resources intentionally left unmapped by deterministic rules due to insufficient or placeholder signals.
        </p>
        {reviewQueue.unmapped_books.length === 0 && reviewQueue.unmapped_papers.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>Every resource has at least one active domain mapping.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Title</th>
                  <th>Assign Domain</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {reviewQueue.unmapped_books.map((b) => {
                  const key = `BOOK-${b.id}`;
                  return (
                    <tr key={key}>
                      <td><StatusBadge status="BOOK" /></td>
                      <td style={{ fontWeight: 500 }}>{b.title}</td>
                      <td>
                        <select
                          className="select-control"
                          value={assignDomainByKey[key] || ''}
                          onChange={(e) => setAssignDomainByKey((p) => ({ ...p, [key]: e.target.value }))}
                        >
                          <option value="">Select domain...</option>
                          {activeDomains.map((d) => <option key={d.domain_id} value={d.domain_id}>{d.domain_name}</option>)}
                        </select>
                      </td>
                      <td>
                        <button type="button" className="btn btn-primary btn-sm" disabled={!assignDomainByKey[key]} onClick={() => handleAssignUnmapped('BOOK', b.id)}>
                          Assign
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {reviewQueue.unmapped_papers.map((p) => {
                  const key = `PAPER-${p.id}`;
                  return (
                    <tr key={key}>
                      <td><StatusBadge status="PAPER" /></td>
                      <td style={{ fontWeight: 500 }}>{formatPaperTitle(p.title).display}</td>
                      <td>
                        <select
                          className="select-control"
                          value={assignDomainByKey[key] || ''}
                          onChange={(e) => setAssignDomainByKey((prev) => ({ ...prev, [key]: e.target.value }))}
                        >
                          <option value="">Select domain...</option>
                          {activeDomains.map((d) => <option key={d.domain_id} value={d.domain_id}>{d.domain_name}</option>)}
                        </select>
                      </td>
                      <td>
                        <button type="button" className="btn btn-primary btn-sm" disabled={!assignDomainByKey[key]} onClick={() => handleAssignUnmapped('PAPER', p.id)}>
                          Assign
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Classification Review Queue */}
      <section className="surface-card">
        <div className="section-header">
          <div>
            <h2 className="section-title">Classification Review Queue ({reviewQueue.mappings.length})</h2>
            <p className="section-subtitle">Approve or reject automated domain classifications.</p>
          </div>
          <select className="select-control" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="PENDING_REVIEW">Pending Review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="ALL">All Statuses</option>
          </select>
        </div>

        {reviewQueue.mappings.length === 0 ? (
          <EmptyState icon={Check} title="Queue is clear" description="No mappings match the selected review status." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Resource</th>
                  <th>Domain</th>
                  <th>Score</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Review</th>
                </tr>
              </thead>
              <tbody>
                {reviewQueue.mappings.slice(0, 40).map((m) => (
                  <tr key={`${m.resource_type}-${m.resource_id}-${m.domain_id}`}>
                    <td><StatusBadge status={m.resource_type} /></td>
                    <td style={{ fontWeight: 500, maxWidth: '300px' }}>
                      {m.resource_type === 'PAPER' ? formatPaperTitle(m.title).display : m.title}
                    </td>
                    <td>{m.domain_name}</td>
                    <td>{Math.round(m.relevance_score * 100)}%</td>
                    <td><span className="mono" style={{ fontSize: '0.75rem' }}>{m.assignment_source}</span></td>
                    <td><StatusBadge status={m.review_status === 'APPROVED' ? 'AVAILABLE' : m.review_status === 'REJECTED' ? 'OVERDUE' : 'PENDING'} label={m.review_status} /></td>
                    <td>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleReviewAction(m, 'APPROVED')} title="Approve">
                          <Check size={13} />
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => handleReviewAction(m, 'REJECTED')} title="Reject">
                          <X size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Real Domain Analytics */}
      {domainAnalytics && (
        <section className="surface-card">
          <div className="section-header">
            <div>
              <h2 className="section-title">
                <BarChart3 size={17} color="var(--color-ai)" />
                Domain Analytics (Live Database Records)
              </h2>
              <p className="section-subtitle">{domainAnalytics.source_note}</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Domain</th>
                  <th>Books</th>
                  <th>Papers</th>
                  <th>Borrows</th>
                  <th>Paper Interactions</th>
                  <th>Engaged Users</th>
                </tr>
              </thead>
              <tbody>
                {domainAnalytics.domains.map((row) => (
                  <tr key={row.domain_id}>
                    <td style={{ fontWeight: 600 }}>{row.domain_name}</td>
                    <td>{row.book_count}</td>
                    <td>{row.paper_count}</td>
                    <td>{row.books_borrowed}</td>
                    <td>{row.paper_interactions}</td>
                    <td>{row.engaged_users}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
