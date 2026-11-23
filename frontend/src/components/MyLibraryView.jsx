import React, { useState, useEffect } from 'react';
import { 
  getMyLoans, 
  returnBook, 
  getMyReservations, 
  cancelReservation, 
  getMyFines, 
  payFine, 
  getSavedPapers 
} from '../api';

export default function MyLibraryView({ user }) {
  const [activeSection, setActiveSection] = useState('loans');
  const [loans, setLoans] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [finesData, setFinesData] = useState({ total_unpaid: 0, fines: [] });
  const [savedPapers, setSavedPapers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setActionMsg('');
    setActionError('');
    try {
      const [lRes, rRes, fRes, sRes] = await Promise.all([
        getMyLoans(false),
        getMyReservations(),
        getMyFines(),
        getSavedPapers()
      ]);
      setLoans(lRes);
      setReservations(rRes);
      setFinesData(fRes);
      setSavedPapers(sRes);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleReturn = async (loanId) => {
    try {
      const res = await returnBook(loanId);
      setActionMsg(res.message);
      loadAll();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleCancelReservation = async (resId) => {
    try {
      const res = await cancelReservation(resId);
      setActionMsg(res.message);
      loadAll();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handlePayFine = async (fineId) => {
    try {
      const res = await payFine(fineId);
      setActionMsg(res.message);
      loadAll();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const activeLoans = loans.filter(l => !l.return_date);
  const pastLoans = loans.filter(l => l.return_date);

  return (
    <div>
      <div style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '1.8rem', margin: '0 0 6px 0' }}>My Library Portfolio</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          Manage your active book circulation, return borrowed textbooks, track reservations, and clear fines.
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

      {/* Navigation Sub-Tabs */}
      <div className="filter-bar" style={{ marginBottom: '24px' }}>
        <button
          className={`filter-pill ${activeSection === 'loans' ? 'active' : ''}`}
          onClick={() => setActiveSection('loans')}
        >
          📖 Active Loans ({activeLoans.length})
        </button>
        <button
          className={`filter-pill ${activeSection === 'history' ? 'active' : ''}`}
          onClick={() => setActiveSection('history')}
        >
          📜 Borrowing History ({pastLoans.length})
        </button>
        <button
          className={`filter-pill ${activeSection === 'reservations' ? 'active' : ''}`}
          onClick={() => setActiveSection('reservations')}
        >
          🔖 Reservations ({reservations.length})
        </button>
        <button
          className={`filter-pill ${activeSection === 'fines' ? 'active' : ''}`}
          onClick={() => setActiveSection('fines')}
        >
          💳 Fines (${finesData.total_unpaid.toFixed(2)})
        </button>
        <button
          className={`filter-pill ${activeSection === 'saved' ? 'active' : ''}`}
          onClick={() => setActiveSection('saved')}
        >
          ⭐ Saved Papers ({savedPapers.length})
        </button>
      </div>

      {loading ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '40px' }}>Loading your library portfolio...</div>
      ) : (
        <>
          {/* SECTION: ACTIVE LOANS */}
          {activeSection === 'loans' && (
            <div className="glass-panel">
              <h3 style={{ marginTop: 0 }}>Active Borrowed Books</h3>
              {activeLoans.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)' }}>You currently have no active borrowed books.</p>
              ) : (
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Book Title</th>
                        <th>Barcode</th>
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
                          <td style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{l.barcode}</td>
                          <td>{new Date(l.borrow_date).toLocaleDateString()}</td>
                          <td style={{ color: l.status === 'OVERDUE' ? '#f87171' : 'inherit', fontWeight: l.status === 'OVERDUE' ? 700 : 400 }}>
                            {new Date(l.due_date).toLocaleDateString()}
                          </td>
                          <td>
                            <span className={`badge ${l.status === 'OVERDUE' ? 'badge-overdue' : 'badge-borrowed'}`}>
                              {l.status}
                            </span>
                          </td>
                          <td style={{ color: l.fine > 0 ? '#f87171' : 'var(--text-secondary)' }}>
                            ${l.fine.toFixed(2)}
                          </td>
                          <td>
                            <button
                              className="btn-primary"
                              style={{ padding: '6px 14px', fontSize: '0.85rem' }}
                              onClick={() => handleReturn(l.id)}
                            >
                              Return Book
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: BORROWING HISTORY */}
          {activeSection === 'history' && (
            <div className="glass-panel">
              <h3 style={{ marginTop: 0 }}>Borrowing History</h3>
              {pastLoans.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)' }}>No past borrowing records.</p>
              ) : (
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Book Title</th>
                        <th>Barcode</th>
                        <th>Borrow Date</th>
                        <th>Return Date</th>
                        <th>Fine Charged</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pastLoans.map((l) => (
                        <tr key={l.id}>
                          <td style={{ fontWeight: 600 }}>{l.book_title}</td>
                          <td style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{l.barcode}</td>
                          <td>{new Date(l.borrow_date).toLocaleDateString()}</td>
                          <td>{new Date(l.return_date).toLocaleDateString()}</td>
                          <td>${l.fine.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: RESERVATIONS */}
          {activeSection === 'reservations' && (
            <div className="glass-panel">
              <h3 style={{ marginTop: 0 }}>Active Book Reservations</h3>
              {reservations.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)' }}>You have no reservations currently on hold.</p>
              ) : (
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Book Title</th>
                        <th>Reservation Date</th>
                        <th>Expires On</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reservations.map((r) => (
                        <tr key={r.id}>
                          <td style={{ fontWeight: 600 }}>{r.book_title}</td>
                          <td>{new Date(r.reservation_date).toLocaleDateString()}</td>
                          <td>{r.expiry_date ? new Date(r.expiry_date).toLocaleDateString() : 'N/A'}</td>
                          <td>
                            <span className={`badge ${r.status === 'PENDING' ? 'badge-pending' : 'badge-available'}`}>
                              {r.status}
                            </span>
                          </td>
                          <td>
                            {r.status === 'PENDING' && (
                              <button
                                className="btn-danger"
                                style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                                onClick={() => handleCancelReservation(r.id)}
                              >
                                Cancel Hold
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: FINES */}
          {activeSection === 'fines' && (
            <div className="glass-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <h3 style={{ margin: 0 }}>Library Fines & Overdue Charges</h3>
                <div style={{ fontSize: '1.2rem', fontWeight: 700, color: finesData.total_unpaid > 0 ? '#f87171' : '#34d399' }}>
                  Total Unpaid: ${finesData.total_unpaid.toFixed(2)}
                </div>
              </div>

              {finesData.fines.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)' }}>Good news! You have no fines on your account.</p>
              ) : (
                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Reason</th>
                        <th>Amount</th>
                        <th>Issue Date</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {finesData.fines.map((f) => (
                        <tr key={f.id}>
                          <td>{f.reason}</td>
                          <td style={{ fontWeight: 600 }}>${f.amount.toFixed(2)}</td>
                          <td>{new Date(f.issue_date).toLocaleDateString()}</td>
                          <td>
                            <span className={`badge ${f.status === 'UNPAID' ? 'badge-overdue' : 'badge-available'}`}>
                              {f.status}
                            </span>
                          </td>
                          <td>
                            {f.status === 'UNPAID' && (
                              <button
                                className="btn-success"
                                style={{ padding: '4px 12px', fontSize: '0.82rem' }}
                                onClick={() => handlePayFine(f.id)}
                              >
                                Pay Now
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: SAVED PAPERS */}
          {activeSection === 'saved' && (
            <div className="glass-panel">
              <h3 style={{ marginTop: 0 }}>Saved Research Bookmarks</h3>
              {savedPapers.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)' }}>You haven't bookmarked any research papers yet. Use the Research Repository or AI Search to save interesting publications.</p>
              ) : (
                <div className="grid-container">
                  {savedPapers.map((p) => (
                    <div key={p.id} className="card glass-panel" style={{ background: 'rgba(15,23,42,0.6)' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                          <span className="badge" style={{ background: 'rgba(59,130,246,0.2)', color: '#60a5fa' }}>
                            {p.access_level || 'PUBLIC'}
                          </span>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Year {p.year}</span>
                        </div>
                        <h4 style={{ margin: '0 0 8px 0', color: '#f8fafc' }}>{p.title}</h4>
                        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                          {p.abstract.substring(0, 160)}...
                        </p>
                      </div>
                      {p.document_url && (
                        <div style={{ marginTop: '12px' }}>
                          <a
                            href={p.document_url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-secondary"
                            style={{ display: 'inline-block', textDecoration: 'none', fontSize: '0.82rem', padding: '6px 12px' }}
                          >
                            Open Full Text PDF ↗
                          </a>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
