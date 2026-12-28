import React, { useState, useEffect, useCallback } from 'react';
import {
  BookOpen,
  Bookmark,
  CreditCard,
  FileText,
  Sparkles,
  ArrowRight,
  Clock,
  Library,
  ShieldCheck,
  ExternalLink
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import StatTile from './ui/StatTile';
import StatusBadge from './ui/StatusBadge';
import {
  LoadingState,
  ErrorState,
  EmptyState,
  AlertBanner,
  ConfirmDialog
} from './ui/StateFeedback';
import {
  getAnalyticsSummary,
  getMyLoans,
  getMyReservations,
  getMyFines,
  getRecommendations,
  getSavedPapers,
  getBooks,
  returnBook
} from '../api';
import { formatPaperTitle, formatDateReadable, getDueRelativeLabel } from '../utils/formatters';

export default function DashboardView({
  user,
  setActiveTab,
  onOpenAuth,
  onOpenBookDetail,
  onOpenPaperDetail
}) {
  const [analytics, setAnalytics] = useState(null);
  const [loans, setLoans] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [fines, setFines] = useState({ total_unpaid: 0, fines: [] });
  const [recommendations, setRecommendations] = useState([]);
  const [savedPapers, setSavedPapers] = useState([]);
  const [recentBooks, setRecentBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmReturnLoan, setConfirmReturnLoan] = useState(null);
  const [returning, setReturning] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [summaryRes, booksRes] = await Promise.all([
        getAnalyticsSummary(),
        getBooks({ limit: 4 })
      ]);
      setAnalytics(summaryRes);
      setRecentBooks(booksRes || []);

      if (user) {
        const [myLoans, myRes, myFn, myRecs, mySaved] = await Promise.allSettled([
          getMyLoans(false),
          getMyReservations(),
          getMyFines(),
          getRecommendations(),
          getSavedPapers()
        ]);

        if (myLoans.status === 'fulfilled') setLoans(myLoans.value);
        if (myRes.status === 'fulfilled') setReservations(myRes.value);
        if (myFn.status === 'fulfilled') setFines(myFn.value);
        if (myRecs.status === 'fulfilled') setRecommendations(myRecs.value);
        if (mySaved.status === 'fulfilled') setSavedPapers(mySaved.value);
      } else {
        setLoans([]);
        setReservations([]);
        setFines({ total_unpaid: 0, fines: [] });
        setRecommendations([]);
        setSavedPapers([]);
      }
    } catch (err) {
      setError(err.message || 'Failed to load workspace summary.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const t = setTimeout(() => { loadData(); }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const handleConfirmReturn = async () => {
    if (!confirmReturnLoan) return;
    setReturning(true);
    setActionError('');
    try {
      const res = await returnBook(confirmReturnLoan.id);
      setActionMsg(res.message);
      setConfirmReturnLoan(null);
      loadData();
    } catch (err) {
      setActionError(err.message || 'Unable to process book return.');
    } finally {
      setReturning(false);
    }
  };

  if (loading && !analytics) {
    return <LoadingState message="Loading academic workspace..." />;
  }

  if (error && !analytics) {
    return <ErrorState message={error} onRetry={loadData} />;
  }

  const role = (user?.role || 'guest').toLowerCase();
  const isStaff = role === 'librarian' || role === 'admin';
  const activeLoans = loans.filter((l) => !l.return_date);
  const pendingReservations = reservations.filter((r) => r.status === 'PENDING');
  const overduePersonal = activeLoans.filter((l) => l.status === 'OVERDUE').length;

  const maxCategoryCount = Math.max(
    1,
    ...(analytics?.popular_categories?.map((c) => c.count) || [1])
  );
  const maxTrendCount = Math.max(
    1,
    ...(analytics?.research_trends?.map((t) => t.count) || [1])
  );

  return (
    <div>
      <PageHeader
        eyebrow={user ? `${role} Workspace` : 'Institutional Digital Library'}
        title={user ? `Welcome back, ${user.name}` : 'LibraAI Academic Library & Research Platform'}
        subtitle={
          user
            ? 'Review active circulation, saved research, and personalized discovery across the collection.'
            : 'Search physical holdings, browse indexed research publications, and explore semantic vector discovery.'
        }
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('catalog')}>
              <BookOpen size={15} />
              Browse Catalogue
            </button>
            <button type="button" className="btn btn-ai" onClick={() => setActiveTab('semantic')}>
              <Sparkles size={15} />
              AI Discovery
            </button>
            {isStaff && (
              <button type="button" className="btn btn-primary" onClick={() => setActiveTab('admin')}>
                <ShieldCheck size={15} />
                Librarian Desk
              </button>
            )}
            {!user && (
              <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
                Sign In
              </button>
            )}
          </>
        }
      />

      <AlertBanner type="success" message={actionMsg} onDismiss={() => setActionMsg('')} />
      <AlertBanner type="error" message={actionError} onDismiss={() => setActionError('')} />

      {/* Restrained KPI Strip */}
      <div className="stats-grid">
        {user && !isStaff ? (
          <>
            <StatTile
              label="Active Loans"
              value={activeLoans.length}
              subtext={
                overduePersonal > 0
                  ? `${overduePersonal} overdue item${overduePersonal > 1 ? 's' : ''}`
                  : 'All loans within due date'
              }
              icon={BookOpen}
              tone={overduePersonal > 0 ? 'danger' : 'primary'}
              onClick={() => setActiveTab('mylibrary')}
            />
            <StatTile
              label="Reservations"
              value={pendingReservations.length}
              subtext="Pending catalogue holds"
              icon={Bookmark}
              tone="gold"
              onClick={() => setActiveTab('mylibrary')}
            />
            <StatTile
              label="Outstanding Fines"
              value={`$${fines.total_unpaid.toFixed(2)}`}
              subtext={fines.total_unpaid > 0 ? 'Payment due at desk or online' : 'Account in good standing'}
              icon={CreditCard}
              tone={fines.total_unpaid > 0 ? 'danger' : 'primary'}
              onClick={() => setActiveTab('mylibrary')}
            />
            <StatTile
              label="Saved Papers"
              value={savedPapers.length}
              subtext="Bookmarked publications"
              icon={FileText}
              tone="ai"
              onClick={() => setActiveTab('mylibrary')}
            />
          </>
        ) : (
          <>
            <StatTile
              label="Catalogue Holdings"
              value={analytics?.total_books ?? 0}
              subtext={`${analytics?.available_copies ?? 0} physical copies available`}
              icon={BookOpen}
              tone="primary"
              onClick={() => setActiveTab('catalog')}
            />
            <StatTile
              label="Research Corpus"
              value={analytics?.total_papers ?? 0}
              subtext="384D vector-indexed publications"
              icon={FileText}
              tone="ai"
              onClick={() => setActiveTab('research')}
            />
            <StatTile
              label="Active Circulation"
              value={analytics?.active_loans ?? 0}
              subtext={`${analytics?.overdue_loans ?? 0} overdue across borrowers`}
              icon={Clock}
              tone={(analytics?.overdue_loans ?? 0) > 0 ? 'danger' : 'primary'}
              onClick={isStaff ? () => setActiveTab('admin') : undefined}
            />
            <StatTile
              label={user ? 'Saved Papers' : 'Pending Holds'}
              value={user ? savedPapers.length : analytics?.pending_reservations ?? 0}
              subtext={
                user
                  ? `$${(analytics?.unpaid_fines_total ?? 0).toFixed(2)} library-wide unpaid fines`
                  : `${analytics?.total_users ?? 0} registered members`
              }
              icon={Bookmark}
              tone="gold"
              onClick={() => setActiveTab(isStaff ? 'admin' : 'research')}
            />
          </>
        )}
      </div>

      {/* Main Workspace Split: Active Loans + Saved / Recent Activity */}
      {user ? (
        <div className="dashboard-split">
          {/* Active Loans */}
          <section className="surface-card">
            <div className="section-header">
              <div>
                <h2 className="section-title">
                  <Library size={17} color="var(--color-primary)" />
                  Your Active Loans
                </h2>
                <p className="section-subtitle">Current checked-out holdings and due dates</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('mylibrary')}>
                Manage all
                <ArrowRight size={14} />
              </button>
            </div>

            {activeLoans.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="No active book loans"
                description="You do not currently have any physical books checked out."
                action={
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('catalog')}>
                    Explore Book Catalogue
                  </button>
                }
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Due Date</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeLoans.slice(0, 4).map((loan) => (
                      <tr key={loan.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{loan.book_title}</div>
                          <div className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {loan.barcode || `Copy #${loan.copy_id}`}
                          </div>
                        </td>
                        <td>
                          <div>{formatDateReadable(loan.due_date)}</div>
                          <div style={{ fontSize: '0.74rem', color: loan.status === 'OVERDUE' ? 'var(--status-danger-text)' : 'var(--text-muted)' }}>
                            {getDueRelativeLabel(loan.due_date)}
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={loan.status} />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setConfirmReturnLoan(loan)}
                          >
                            Return
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Saved Papers & Recent Reservations */}
          <section className="surface-card">
            <div className="section-header">
              <div>
                <h2 className="section-title">
                  <Bookmark size={17} color="var(--color-ai)" />
                  Saved Research Papers
                </h2>
                <p className="section-subtitle">Quick access to your bookmarked publications</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('mylibrary')}>
                All saved
                <ArrowRight size={14} />
              </button>
            </div>

            {savedPapers.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="No saved papers yet"
                description="Bookmark research papers in the repository or AI Discovery to keep them handy here."
                action={
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('research')}>
                    Browse Research Repository
                  </button>
                }
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {savedPapers.slice(0, 4).map((p) => {
                  const titleInfo = formatPaperTitle(p.title);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className="similar-paper-item"
                      onClick={() => onOpenPaperDetail(p.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                          {titleInfo.display}
                        </span>
                        <span className="paper-year">{p.year}</span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                        Saved {formatDateReadable(p.saved_at)} · {p.access_level || 'PUBLIC'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {pendingReservations.length > 0 && (
              <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '6px', textTransform: 'uppercase' }}>
                  Active Holds ({pendingReservations.length})
                </div>
                {pendingReservations.slice(0, 2).map((r) => (
                  <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.83rem', padding: '4px 0' }}>
                    <span style={{ fontWeight: 500 }}>{r.book_title}</span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                      Expires {formatDateReadable(r.expiry_date)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* AI Recommendations Section (Signed in) */}
      {user && (
        <section style={{ marginBottom: '24px' }}>
          <div className="section-header">
            <div>
              <h2 className="section-title">
                <Sparkles size={17} color="var(--color-ai)" />
                Recommended Books &amp; Research
              </h2>
              <p className="section-subtitle">
                Derived from your borrowing history, declared interests, and saved publications
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('semantic')}>
              Customize in AI Discovery
              <ArrowRight size={14} />
            </button>
          </div>

          {recommendations.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="No personalized recommendations yet"
              description="Borrow books, save research papers, or declare research interests in AI Discovery to tailor suggestions."
            />
          ) : (
            <div className="cards-grid">
              {recommendations.slice(0, 4).map((rec) => {
                const isPaper = rec.target_type === 'PAPER';
                const displayTitle = isPaper ? formatPaperTitle(rec.title).display : rec.title;
                return (
                  <article key={`${rec.target_type}-${rec.item_id}`} className="paper-card">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <StatusBadge status={rec.target_type} />
                        {typeof rec.score === 'number' && (
                          <StatusBadge
                            status="SCORE"
                            tone="ai"
                            label={`${(rec.score * 100).toFixed(0)}% Match`}
                          />
                        )}
                      </div>
                      <h3 className="paper-title">{displayTitle}</h3>
                      <p className="paper-abstract">{rec.description}</p>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
                      {rec.reason && (
                        <div style={{ fontSize: '0.79rem', color: 'var(--color-ai)' }}>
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
                        {isPaper ? 'Inspect Paper Details' : 'View Book & Copies'}
                        <ExternalLink size={13} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Recently Accessed / Highlighted Holdings & Corpus Insights */}
      <div className="cards-grid-2col" style={{ marginBottom: '22px' }}>
        <section className="surface-card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Most Viewed Research Papers</h2>
              <p className="section-subtitle">Recorded repository reading activity</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('research')}>
              Repository
              <ArrowRight size={14} />
            </button>
          </div>
          {analytics?.most_viewed_papers?.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {analytics.most_viewed_papers.map((vp) => (
                <button
                  key={vp.id}
                  type="button"
                  className="similar-paper-item"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}
                  onClick={() => onOpenPaperDetail(vp.id)}
                >
                  <span style={{ fontWeight: 500, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                    {formatPaperTitle(vp.title).display}
                  </span>
                  <StatusBadge status="VIEWS" tone="neutral" label={`${vp.views} views`} />
                </button>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              No paper view activity recorded yet. Open any publication in the repository to inspect it.
            </p>
          )}
        </section>

        <section className="surface-card">
          <div className="section-header">
            <div>
              <h2 className="section-title">Catalogue Highlights</h2>
              <p className="section-subtitle">Available textbooks and reference works</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('catalog')}>
              Full catalogue
              <ArrowRight size={14} />
            </button>
          </div>
          {recentBooks.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {recentBooks.slice(0, 4).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="similar-paper-item"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}
                  onClick={() => onOpenBookDetail(b.id)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                      {b.title}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {b.category?.name || 'General'} · {b.year}
                    </div>
                  </div>
                  <StatusBadge
                    status={b.available_copies_count > 0 ? 'AVAILABLE' : 'CHECKED_OUT'}
                    label={`${b.available_copies_count}/${b.total_copies_count}`}
                  />
                </button>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              No books available in the catalogue.
            </p>
          )}
        </section>
      </div>

      {/* Collection Distribution */}
      <div className="cards-grid-2col">
        <section className="surface-card">
          <div className="section-header">
            <h2 className="section-title">Catalogue by Subject Category</h2>
          </div>
          <div className="bar-list">
            {analytics?.popular_categories?.map((cat) => (
              <div key={cat.category} className="bar-row">
                <div className="bar-row-head">
                  <span style={{ fontWeight: 500 }}>{cat.category}</span>
                  <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {cat.count} {cat.count === 1 ? 'title' : 'titles'}
                  </span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill-primary"
                    style={{ width: `${Math.max(6, (cat.count / maxCategoryCount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="surface-card">
          <div className="section-header">
            <h2 className="section-title">Research Corpus by Publication Year</h2>
          </div>
          <div className="bar-list">
            {analytics?.research_trends?.map((trend) => (
              <div key={trend.year} className="bar-row">
                <div className="bar-row-head">
                  <span style={{ fontWeight: 500 }}>{trend.year}</span>
                  <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {trend.count} {trend.count === 1 ? 'paper' : 'papers'}
                  </span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill-ai"
                    style={{ width: `${Math.max(6, (trend.count / maxTrendCount) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <ConfirmDialog
        isOpen={Boolean(confirmReturnLoan)}
        title="Return Borrowed Book"
        message={
          confirmReturnLoan
            ? `Confirm returning "${confirmReturnLoan.book_title}" (${confirmReturnLoan.barcode || `Copy #${confirmReturnLoan.copy_id}`})? Any overdue fine will be assessed automatically.`
            : ''
        }
        confirmLabel="Confirm Return"
        loading={returning}
        onConfirm={handleConfirmReturn}
        onCancel={() => setConfirmReturnLoan(null)}
      />
    </div>
  );
}
