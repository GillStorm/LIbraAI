import React, { useState, useEffect, useCallback } from 'react';
import {
  BookOpen,
  History,
  Bookmark,
  CreditCard,
  FileText,
  ExternalLink,
  Trash2
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import StatusBadge from './ui/StatusBadge';
import {
  LoadingState,
  EmptyState,
  ErrorState,
  AlertBanner,
  ConfirmDialog
} from './ui/StateFeedback';
import {
  getMyLoans,
  returnBook,
  getMyReservations,
  cancelReservation,
  getMyFines,
  payFine,
  getSavedPapers,
  removeSavedPaper,
  accessPaperDocument
} from '../api';
import {
  formatPaperTitle,
  analyzePaperAbstract,
  getPaperMetadataInfo,
  formatDateReadable,
  getDueRelativeLabel
} from '../utils/formatters';

export default function MyLibraryView({ user, onOpenPaperDetail, onSavedChanged }) {
  const [activeSection, setActiveSection] = useState('loans');
  const [loans, setLoans] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [finesData, setFinesData] = useState({ total_unpaid: 0, fines: [] });
  const [savedPapers, setSavedPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  // Confirmation modal state
  const [confirmState, setConfirmState] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [lRes, rRes, fRes, sRes] = await Promise.all([
        getMyLoans(false),
        getMyReservations(),
        getMyFines(),
        getSavedPapers()
      ]);
      setLoans(lRes || []);
      setReservations(rRes || []);
      setFinesData(fRes || { total_unpaid: 0, fines: [] });
      setSavedPapers(sRes || []);
    } catch (err) {
      setError(err.message || 'Failed to load your library portfolio.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { loadAll(); }, 0);
    return () => clearTimeout(t);
  }, [loadAll]);

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    setActionMsg('');
    setActionError('');
    try {
      let res;
      if (confirmState.type === 'return') {
        res = await returnBook(confirmState.item.id);
      } else if (confirmState.type === 'cancel_res') {
        res = await cancelReservation(confirmState.item.id);
      } else if (confirmState.type === 'pay_fine') {
        res = await payFine(confirmState.item.id);
      } else if (confirmState.type === 'unsave_paper') {
        res = await removeSavedPaper(confirmState.item.id);
        if (onSavedChanged) onSavedChanged();
      }
      setActionMsg(res?.message || 'Action completed successfully.');
      setConfirmState(null);
      await loadAll();
    } catch (err) {
      setActionError(err.message || 'Unable to complete action.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleOpenPdf = async (paper) => {
    setActionError('');
    try {
      await accessPaperDocument(paper);
    } catch (err) {
      setActionError(err.message || 'Unable to open PDF document.');
    }
  };

  const activeLoans = loans.filter((l) => !l.return_date);
  const pastLoans = loans.filter((l) => l.return_date);
  const pendingResCount = reservations.filter((r) => r.status === 'PENDING').length;

  const sections = [
    { id: 'loans', label: 'Active Loans', count: activeLoans.length, icon: BookOpen },
    { id: 'history', label: 'Borrowing History', count: pastLoans.length, icon: History },
    { id: 'reservations', label: 'Reservations', count: pendingResCount || reservations.length, icon: Bookmark },
    { id: 'fines', label: 'Fines', count: `$${finesData.total_unpaid.toFixed(2)}`, icon: CreditCard },
    { id: 'saved', label: 'Saved Papers', count: savedPapers.length, icon: FileText }
  ];

  return (
    <div>
      <PageHeader
        eyebrow={`${user.name} · ${user.role}`}
        title="My Library"
        subtitle="Track checked-out items, due dates, reservations, outstanding fines, and saved research bookmarks."
      />

      <AlertBanner type="success" message={actionMsg} onDismiss={() => setActionMsg('')} />
      <AlertBanner type="error" message={actionError} onDismiss={() => setActionError('')} />

      <div style={{ marginBottom: '20px' }}>
        <div className="segmented-tabs" role="tablist" aria-label="My Library sections">
          {sections.map((sec) => {
            const Icon = sec.icon;
            const isActive = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`segmented-tab ${isActive ? 'active' : ''}`}
                onClick={() => setActiveSection(sec.id)}
              >
                <Icon size={15} />
                <span>{sec.label}</span>
                <span className="pill-count">{sec.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading your circulation and research records..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAll} />
      ) : (
        <>
          {activeSection === 'loans' && (
            <section className="surface-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title">Active Loans</h2>
                  <p className="section-subtitle">Books currently issued to your account</p>
                </div>
              </div>

              {activeLoans.length === 0 ? (
                <EmptyState
                  icon={BookOpen}
                  title="No active loans"
                  description="You currently have no checked-out books."
                />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book Title</th>
                        <th>Copy Barcode</th>
                        <th>Borrow Date</th>
                        <th>Due Date</th>
                        <th>Status</th>
                        <th>Projected Fine</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeLoans.map((l) => (
                        <tr key={l.id}>
                          <td style={{ fontWeight: 600 }}>{l.book_title}</td>
                          <td className="mono" style={{ color: 'var(--text-secondary)' }}>{l.barcode || `COPY-${l.copy_id}`}</td>
                          <td>{formatDateReadable(l.borrow_date)}</td>
                          <td>
                            <div style={{ fontWeight: l.status === 'OVERDUE' ? 600 : 400, color: l.status === 'OVERDUE' ? 'var(--status-danger-text)' : 'inherit' }}>
                              {formatDateReadable(l.due_date)}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: l.status === 'OVERDUE' ? 'var(--status-danger-text)' : 'var(--text-muted)' }}>
                              {getDueRelativeLabel(l.due_date)}
                            </div>
                          </td>
                          <td><StatusBadge status={l.status} /></td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: l.fine > 0 ? 'var(--status-danger-text)' : 'var(--text-muted)' }}>
                            ${l.fine.toFixed(2)}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                setConfirmState({
                                  type: 'return',
                                  item: l,
                                  title: 'Return Borrowed Copy',
                                  message: `Return "${l.book_title}" (${l.barcode || `Copy #${l.copy_id}`})?`,
                                  confirmLabel: 'Confirm Return'
                                })
                              }
                            >
                              Return Copy
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeSection === 'history' && (
            <section className="surface-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title">Borrowing History</h2>
                  <p className="section-subtitle">Completed and returned circulation transactions</p>
                </div>
              </div>

              {pastLoans.length === 0 ? (
                <EmptyState
                  icon={History}
                  title="No borrowing history"
                  description="Returned book transactions will appear here."
                />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book Title</th>
                        <th>Copy Barcode</th>
                        <th>Borrow Date</th>
                        <th>Return Date</th>
                        <th>Status</th>
                        <th>Fine Assessed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pastLoans.map((l) => (
                        <tr key={l.id}>
                          <td style={{ fontWeight: 600 }}>{l.book_title}</td>
                          <td className="mono" style={{ color: 'var(--text-secondary)' }}>{l.barcode || `COPY-${l.copy_id}`}</td>
                          <td>{formatDateReadable(l.borrow_date)}</td>
                          <td>{formatDateReadable(l.return_date)}</td>
                          <td><StatusBadge status="RETURNED" /></td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>${l.fine.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeSection === 'reservations' && (
            <section className="surface-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title">Reservations &amp; Holds</h2>
                  <p className="section-subtitle">Pending, fulfilled, expired, and cancelled holds</p>
                </div>
              </div>

              {reservations.length === 0 ? (
                <EmptyState
                  icon={Bookmark}
                  title="No book reservations"
                  description="When all copies of a book are checked out, you can place a hold from the Book Catalogue."
                />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Book Title</th>
                        <th>Reserved On</th>
                        <th>Hold Expiry</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reservations.map((r) => (
                        <tr key={r.id}>
                          <td style={{ fontWeight: 600 }}>{r.book_title}</td>
                          <td>{formatDateReadable(r.reservation_date)}</td>
                          <td>{formatDateReadable(r.expiry_date)}</td>
                          <td><StatusBadge status={r.status} /></td>
                          <td>
                            {r.status === 'PENDING' ? (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() =>
                                  setConfirmState({
                                    type: 'cancel_res',
                                    item: r,
                                    tone: 'danger',
                                    title: 'Cancel Reservation Hold',
                                    message: `Cancel your pending reservation for "${r.book_title}"?`,
                                    confirmLabel: 'Cancel Hold'
                                  })
                                }
                              >
                                Cancel Hold
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeSection === 'fines' && (
            <section className="surface-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title">Library Fines &amp; Assessments</h2>
                  <p className="section-subtitle">Overdue charges and settlement status</p>
                </div>
                <div style={{ fontSize: '0.95rem', fontWeight: 700, color: finesData.total_unpaid > 0 ? 'var(--status-danger-text)' : 'var(--status-success-text)' }}>
                  Unpaid Balance: ${finesData.total_unpaid.toFixed(2)}
                </div>
              </div>

              {finesData.fines.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="No fines recorded"
                  description="Your account has no overdue assessments or unpaid charges."
                />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Reason</th>
                        <th>Amount</th>
                        <th>Issued</th>
                        <th>Paid Date</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {finesData.fines.map((f) => (
                        <tr key={f.id}>
                          <td>{f.reason}</td>
                          <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>${f.amount.toFixed(2)}</td>
                          <td>{formatDateReadable(f.issue_date)}</td>
                          <td>{f.paid_date ? formatDateReadable(f.paid_date) : '—'}</td>
                          <td><StatusBadge status={f.status} /></td>
                          <td>
                            {f.status === 'UNPAID' ? (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() =>
                                  setConfirmState({
                                    type: 'pay_fine',
                                    item: f,
                                    title: 'Confirm Fine Payment',
                                    message: `Record payment of $${f.amount.toFixed(2)} for "${f.reason}"?`,
                                    confirmLabel: 'Pay Fine'
                                  })
                                }
                              >
                                Pay Fine
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Settled</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeSection === 'saved' && (
            <section className="surface-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title">Saved Research Papers</h2>
                  <p className="section-subtitle">Bookmarked papers from Research Repository and AI Discovery</p>
                </div>
              </div>

              {savedPapers.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No saved papers"
                  description="Use Save on any publication in the Research Repository or AI Discovery to collect references here."
                />
              ) : (
                <div className="cards-grid">
                  {savedPapers.map((p) => {
                    const titleInfo = formatPaperTitle(p.title);
                    const absInfo = analyzePaperAbstract(p);
                    const metaInfo = getPaperMetadataInfo(p);

                    return (
                      <article key={p.id} className="paper-card" style={{ background: 'var(--bg-surface-subtle)' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <div className="paper-card-top">
                            <div className="paper-badges-group">
                              <StatusBadge status="TYPE" tone="neutral" label={p.type || 'Unclassified'} />
                              <StatusBadge status={p.access_level || 'PUBLIC'} />
                            </div>
                            <span className="paper-year">{p.year}</span>
                          </div>

                          <h3 className="paper-title">{titleInfo.display}</h3>
                          <p className={`paper-authors ${!metaInfo.authorsDisplay ? 'paper-authors-missing' : ''}`}>
                            {metaInfo.authorsDisplay || 'Authors not listed in metadata'}
                          </p>

                          {absInfo.manualAbstract ? (
                            <p className="paper-abstract">{absInfo.manualAbstract}</p>
                          ) : (
                            <div className="paper-fallback-notice">No manual abstract provided</div>
                          )}

                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                            Saved {formatDateReadable(p.saved_at)}
                          </div>
                        </div>

                        <div className="paper-card-footer">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ flex: 1 }}
                            onClick={() => onOpenPaperDetail && onOpenPaperDetail(p.id)}
                          >
                            Details
                          </button>
                          {p.document_url && p.access_level !== 'METADATA_ONLY' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleOpenPdf(p)}
                              title="Open document PDF"
                            >
                              <ExternalLink size={13} />
                              PDF
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ color: 'var(--status-danger-text)' }}
                            aria-label="Remove saved paper"
                            title="Remove from saved papers"
                            onClick={() =>
                              setConfirmState({
                                type: 'unsave_paper',
                                item: p,
                                tone: 'danger',
                                title: 'Remove Bookmark',
                                message: `Remove "${titleInfo.display}" from your saved papers?`,
                                confirmLabel: 'Remove'
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        tone={confirmState?.tone || 'primary'}
        loading={confirmBusy}
        onConfirm={executeConfirmedAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
