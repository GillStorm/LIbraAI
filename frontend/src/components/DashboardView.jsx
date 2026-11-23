import React, { useState, useEffect } from 'react';
import { 
  getAnalyticsSummary, 
  getMyLoans, 
  getMyReservations, 
  getMyFines, 
  getRecommendations, 
  getSavedPapers,
  returnBook,
  payFine
} from '../api';

export default function DashboardView({ user, setActiveTab, onOpenAuth }) {
  const [analytics, setAnalytics] = useState(null);
  const [loans, setLoans] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [fines, setFines] = useState({ total_unpaid: 0, fines: [] });
  const [recommendations, setRecommendations] = useState([]);
  const [savedPapers, setSavedPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const summary = await getAnalyticsSummary();
      setAnalytics(summary);

      if (user) {
        const [myLoans, myRes, myFn, myRecs, mySaved] = await Promise.allSettled([
          getMyLoans(true),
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
      }
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const handleReturn = async (loanId) => {
    try {
      const res = await returnBook(loanId);
      setActionMsg(res.message);
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  const handlePay = async (fineId) => {
    try {
      const res = await payFine(fineId);
      setActionMsg(res.message);
      loadData();
    } catch (err) {
      alert(err.message);
    }
  };

  if (loading && !analytics) {
    return <div className="glass-panel" style={{ textAlign: 'center', padding: '50px' }}>Loading dashboard insights...</div>;
  }

  const role = user?.role || 'guest';

  return (
    <div>
      {/* Welcome Hero */}
      <div className="glass-panel" style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ margin: '0 0 6px 0', fontSize: '2rem' }}>
            {user ? `Welcome back, ${user.name}` : 'Welcome to LibraAI'}
          </h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            {user 
              ? `Logged in as ${role.toUpperCase()} · RV College of Engineering Knowledge Platform`
              : 'AI-Powered Intelligent Academic Library & Vector Research Knowledge System'}
          </p>
        </div>
        {!user && (
          <button className="btn-primary" onClick={onOpenAuth}>
            Sign In to Unlock Full Features
          </button>
        )}
      </div>

      {actionMsg && (
        <div className="alert-banner alert-success">
          <span>{actionMsg}</span>
          <button onClick={() => setActionMsg('')} style={{ background: 'transparent', border: 'none', color: '#6ee7b7', cursor: 'pointer' }}>✕</button>
        </div>
      )}

      {/* Role-Specific Stats / Overall Metrics */}
      <div className="stats-grid">
        {user && role === 'student' ? (
          <>
            <div className="glass-panel stat-card">
              <div className="stat-title">Active Loans</div>
              <div className="stat-number">{loans.length}</div>
              <div className="stat-hint">{loans.some(l => l.status === 'OVERDUE') ? '⚠️ Overdue items present' : 'All loans within due date'}</div>
            </div>
            <div className="glass-panel stat-card">
              <div className="stat-title">Reservations</div>
              <div className="stat-number">{reservations.filter(r => r.status === 'PENDING').length}</div>
              <div className="stat-hint">Active book reservations</div>
            </div>
            <div className="glass-panel stat-card">
              <div className="stat-title">Outstanding Fines</div>
              <div className="stat-number" style={{ color: fines.total_unpaid > 0 ? '#f87171' : '#34d399' }}>
                ${fines.total_unpaid.toFixed(2)}
              </div>
              <div className="stat-hint">{fines.total_unpaid > 0 ? 'Action required' : 'No balance due'}</div>
            </div>
            <div className="glass-panel stat-card">
              <div className="stat-title">Saved Papers</div>
              <div className="stat-number">{savedPapers.length}</div>
              <div className="stat-hint">In your research bookmarks</div>
            </div>
          </>
        ) : (
          <>
            <div className="glass-panel stat-card">
              <div className="stat-title">Total Catalog Books</div>
              <div className="stat-number">{analytics?.total_books || 0}</div>
              <div className="stat-hint">{analytics?.available_copies || 0} physical copies available</div>
            </div>
            <div className="glass-panel stat-card">
              <div className="stat-title">Research Papers Indexed</div>
              <div className="stat-number">{analytics?.total_papers || 0}</div>
              <div className="stat-hint">384-dimensional vector embeddings</div>
            </div>
            <div className="glass-panel stat-card">
              <div className="stat-title">Active Circulation Loans</div>
              <div className="stat-number">{analytics?.active_loans || 0}</div>
              <div className="stat-hint" style={{ color: analytics?.overdue_loans > 0 ? '#f87171' : 'var(--text-secondary)' }}>
                {analytics?.overdue_loans || 0} overdue transactions
              </div>
            </div>
            <div className="glass-panel stat-card">
              <div className="stat-title">Pending Reservations</div>
              <div className="stat-number">{analytics?.pending_reservations || 0}</div>
              <div className="stat-hint">${analytics?.unpaid_fines_total?.toFixed(2) || '0.00'} in outstanding fines</div>
            </div>
          </>
        )}
      </div>

      {/* Student / Faculty Active Loans Preview */}
      {user && loans.length > 0 && (
        <div className="glass-panel" style={{ marginBottom: '28px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h3 style={{ margin: 0 }}>📖 Your Current Active Loans</h3>
            <button className="btn-secondary" onClick={() => setActiveTab('mylibrary')} style={{ fontSize: '0.85rem' }}>
              View All in My Library →
            </button>
          </div>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Book Title</th>
                  <th>Barcode</th>
                  <th>Borrow Date</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {loans.slice(0, 3).map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontWeight: 600 }}>{l.book_title}</td>
                    <td style={{ color: 'var(--text-secondary)', fontFamily: 'monospace' }}>{l.barcode}</td>
                    <td>{new Date(l.borrow_date).toLocaleDateString()}</td>
                    <td style={{ color: l.status === 'OVERDUE' ? '#f87171' : 'inherit' }}>
                      {new Date(l.due_date).toLocaleDateString()}
                    </td>
                    <td>
                      <span className={`badge ${l.status === 'OVERDUE' ? 'badge-overdue' : 'badge-borrowed'}`}>
                        {l.status}
                      </span>
                    </td>
                    <td>
                      <button className="btn-secondary" style={{ padding: '4px 10px', fontSize: '0.8rem' }} onClick={() => handleReturn(l.id)}>
                        Return Copy
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Transparent Content-Based Recommendations */}
      {user && recommendations.length > 0 && (
        <div style={{ marginBottom: '28px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ margin: 0 }}>✨ AI Recommendations for You</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '4px 0 0 0' }}>
                Content-based suggestions derived from your borrow history, declared interests, and research interactions
              </p>
            </div>
          </div>
          <div className="grid-container">
            {recommendations.slice(0, 4).map((rec, idx) => (
              <div key={idx} className="card glass-panel">
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span className="similarity-badge">
                      {(rec.score * 100).toFixed(0)}% Relevance
                    </span>
                    <span className="badge" style={{ background: rec.target_type === 'BOOK' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(139, 92, 246, 0.2)', color: '#93c5fd' }}>
                      {rec.target_type}
                    </span>
                  </div>
                  <h4 style={{ margin: '0 0 8px 0', fontSize: '1.05rem', color: '#f1f5f9' }}>
                    {rec.title}
                  </h4>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: '1.5', margin: '0 0 14px 0' }}>
                    {rec.description}
                  </p>
                </div>
                <div style={{ paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: '0.78rem', color: '#60a5fa', marginBottom: '10px' }}>
                    💡 <em>{rec.reason}</em>
                  </div>
                  <button 
                    className="btn-secondary" 
                    style={{ width: '100%', fontSize: '0.82rem', padding: '6px 10px' }}
                    onClick={() => setActiveTab(rec.target_type === 'BOOK' ? 'catalog' : 'research')}
                  >
                    View in {rec.target_type === 'BOOK' ? 'Catalogue' : 'Repository'} →
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Analytics Highlights for Everyone */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
        <div className="glass-panel">
          <h3 style={{ marginTop: 0, fontSize: '1.15rem' }}>🔥 Most Popular Book Categories</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '14px' }}>
            {analytics?.popular_categories?.map((cat, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px' }}>
                <span style={{ fontWeight: 500 }}>{cat.category}</span>
                <span style={{ color: 'var(--accent-color)', fontWeight: 600 }}>{cat.count} Books</span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-panel">
          <h3 style={{ marginTop: 0, fontSize: '1.15rem' }}>📈 Research Papers by Year</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '14px' }}>
            {analytics?.research_trends?.map((trend, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: '8px' }}>
                <span style={{ fontWeight: 500 }}>Year {trend.year}</span>
                <span style={{ color: '#a78bfa', fontWeight: 600 }}>{trend.count} Papers</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
