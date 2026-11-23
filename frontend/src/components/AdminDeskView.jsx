import React, { useState, useEffect } from 'react';
import { 
  getBooks, 
  getCategories, 
  getAuthors, 
  createBook, 
  addBookCopy,
  getAllLoans, 
  getOverdueLoans, 
  getAllReservations, 
  getAllFines, 
  payFine, 
  getAnalyticsSummary,
  deleteBook
} from '../api';

export default function AdminDeskView({ user }) {
  const [activeTab, setActiveTab] = useState('newbook');
  const [categories, setCategories] = useState([]);
  const [authors, setAuthors] = useState([]);
  const [booksList, setBooksList] = useState([]);
  const [loans, setLoans] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [fines, setFines] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  // Form states for adding book
  const [title, setTitle] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [isbn, setIsbn] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [authorIds, setAuthorIds] = useState([]);
  const [publisher, setPublisher] = useState('');
  const [edition, setEdition] = useState('');
  const [description, setDescription] = useState('');
  const [initialCopies, setInitialCopies] = useState(3);

  // Form states for adding copies
  const [copyBookId, setCopyBookId] = useState('');
  const [copyBarcode, setCopyBarcode] = useState('');
  const [copyLocation, setCopyLocation] = useState('Main Stack Shelf A-1');

  const loadData = async () => {
    setLoading(true);
    try {
      const [cats, auths, books, allLns, overLns, allRes, allFns, anData] = await Promise.all([
        getCategories(),
        getAuthors(),
        getBooks({ limit: 100 }),
        getAllLoans(true),
        getOverdueLoans(),
        getAllReservations(),
        getAllFines(),
        getAnalyticsSummary()
      ]);

      setCategories(cats);
      setAuthors(auths);
      setBooksList(books);
      setLoans(allLns);
      setOverdue(overLns);
      setReservations(allRes);
      setFines(allFns);
      setAnalytics(anData);

      if (cats.length > 0 && !categoryId) {
        setCategoryId(cats[0].id.toString());
      }
      if (books.length > 0 && !copyBookId) {
        setCopyBookId(books[0].id.toString());
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateBook = async (e) => {
    e.preventDefault();
    setActionMsg('');
    setActionError('');
    try {
      const newBook = await createBook({
        title,
        year: parseInt(year),
        isbn: isbn || null,
        category_id: parseInt(categoryId),
        author_ids: authorIds.map(id => parseInt(id)),
        publisher: publisher || null,
        edition: edition || null,
        description: description || null,
        initial_copies: parseInt(initialCopies)
      });
      setActionMsg(`Book '${newBook.title}' added to catalog with ${initialCopies} copies!`);
      setTitle('');
      setIsbn('');
      setPublisher('');
      setDescription('');
      loadData();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleAddCopy = async (e) => {
    e.preventDefault();
    setActionMsg('');
    setActionError('');
    try {
      await addBookCopy(parseInt(copyBookId), {
        available: true,
        status: 'AVAILABLE',
        barcode: copyBarcode || null,
        location: copyLocation
      });
      setActionMsg('Physical copy registered successfully.');
      setCopyBarcode('');
      loadData();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handlePayFine = async (fineId) => {
    try {
      const res = await payFine(fineId);
      setActionMsg(res.message);
      loadData();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleDeactivateBook = async (bookId) => {
    if (!window.confirm('Are you sure you want to deactivate this book from the active catalog?')) return;
    try {
      const res = await deleteBook(bookId);
      setActionMsg(res.message);
      loadData();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '20px' }}>
        <h2 style={{ fontSize: '1.8rem', margin: '0 0 6px 0' }}>Librarian & Administrative Operations</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          Central management console for catalog acquisition, copy inventory, circulation desk, and library analytics.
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

      {/* Admin Subtabs */}
      <div className="filter-bar" style={{ marginBottom: '24px' }}>
        <button
          className={`filter-pill ${activeTab === 'newbook' ? 'active' : ''}`}
          onClick={() => setActiveTab('newbook')}
        >
          ➕ Add New Book
        </button>
        <button
          className={`filter-pill ${activeTab === 'copies' ? 'active' : ''}`}
          onClick={() => setActiveTab('copies')}
        >
          🏷️ Manage Copies
        </button>
        <button
          className={`filter-pill ${activeTab === 'loans' ? 'active' : ''}`}
          onClick={() => setActiveTab('loans')}
        >
          📋 Active Loans ({loans.length})
        </button>
        <button
          className={`filter-pill ${activeTab === 'overdue' ? 'active' : ''}`}
          onClick={() => setActiveTab('overdue')}
        >
          ⚠️ Overdue List ({overdue.length})
        </button>
        <button
          className={`filter-pill ${activeTab === 'reservations' ? 'active' : ''}`}
          onClick={() => setActiveTab('reservations')}
        >
          🔖 Reservations ({reservations.length})
        </button>
        <button
          className={`filter-pill ${activeTab === 'fines' ? 'active' : ''}`}
          onClick={() => setActiveTab('fines')}
        >
          💳 Fines Desk ({fines.length})
        </button>
      </div>

      {/* TAB 1: ADD NEW BOOK */}
      {activeTab === 'newbook' && (
        <div className="glass-panel" style={{ maxWidth: '850px' }}>
          <h3 style={{ marginTop: 0 }}>Acquire New Catalog Title</h3>
          <form onSubmit={handleCreateBook}>
            <div className="form-group">
              <label>Book Title *</label>
              <input
                type="text"
                required
                className="form-control"
                placeholder="e.g. Artificial Intelligence: A Modern Approach"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
              <div className="form-group">
                <label>Category *</label>
                <select
                  className="form-control"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Publication Year</label>
                <input
                  type="number"
                  className="form-control"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>ISBN</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. 978-0134610993"
                  value={isbn}
                  onChange={(e) => setIsbn(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Initial Physical Copies to Add</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  className="form-control"
                  value={initialCopies}
                  onChange={(e) => setInitialCopies(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
              <div className="form-group">
                <label>Publisher</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. Pearson / MIT Press"
                  value={publisher}
                  onChange={(e) => setPublisher(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Edition</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. 4th Edition"
                  value={edition}
                  onChange={(e) => setEdition(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Select Author(s)</label>
              <select
                multiple
                className="form-control"
                style={{ height: '90px' }}
                value={authorIds}
                onChange={(e) => {
                  const opts = Array.from(e.target.selectedOptions, option => option.value);
                  setAuthorIds(opts);
                }}
              >
                {authors.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <small style={{ color: 'var(--text-secondary)' }}>Hold Ctrl (Cmd) to select multiple authors.</small>
            </div>

            <div className="form-group">
              <label>Description / Synopsis</label>
              <textarea
                className="form-control"
                rows="3"
                placeholder="Overview of syllabus, chapters, or topics covered..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              ></textarea>
            </div>

            <button type="submit" className="btn-primary" style={{ marginTop: '10px' }}>
              Save Book to Catalog & Mint Barcodes
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: MANAGE COPIES */}
      {activeTab === 'copies' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '24px' }}>
          <div className="glass-panel">
            <h3 style={{ marginTop: 0 }}>Add Physical Copy</h3>
            <form onSubmit={handleAddCopy}>
              <div className="form-group">
                <label>Select Book</label>
                <select
                  className="form-control"
                  value={copyBookId}
                  onChange={(e) => setCopyBookId(e.target.value)}
                >
                  {booksList.map((b) => (
                    <option key={b.id} value={b.id}>{b.title} (ID: {b.id})</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Barcode Identifier (Auto-generated if blank)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="e.g. LIB-0004-005"
                  value={copyBarcode}
                  onChange={(e) => setCopyBarcode(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Physical Shelf Location</label>
                <input
                  type="text"
                  className="form-control"
                  value={copyLocation}
                  onChange={(e) => setCopyLocation(e.target.value)}
                />
              </div>

              <button type="submit" className="btn-primary" style={{ width: '100%' }}>
                Register Copy to Shelf
              </button>
            </form>
          </div>

          <div className="glass-panel">
            <h3 style={{ marginTop: 0 }}>Active Titles in Collection</h3>
            <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
              {booksList.map((b) => (
                <div key={b.id} style={{ padding: '10px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{b.title}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      {b.available_copies_count} of {b.total_copies_count} Available · {b.category?.name}
                    </div>
                  </div>
                  <button 
                    className="btn-danger" 
                    style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                    onClick={() => handleDeactivateBook(b.id)}
                  >
                    Deactivate
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ACTIVE LOANS */}
      {activeTab === 'loans' && (
        <div className="glass-panel">
          <h3 style={{ marginTop: 0 }}>Active Student Borrow Transactions</h3>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Student Name</th>
                  <th>Book Title</th>
                  <th>Barcode</th>
                  <th>Borrow Date</th>
                  <th>Due Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {loans.map((l) => (
                  <tr key={l.id}>
                    <td style={{ fontWeight: 600 }}>{l.user_name}</td>
                    <td>{l.book_title}</td>
                    <td style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{l.barcode}</td>
                    <td>{new Date(l.borrow_date).toLocaleDateString()}</td>
                    <td>{new Date(l.due_date).toLocaleDateString()}</td>
                    <td>
                      <span className={`badge ${l.status === 'OVERDUE' ? 'badge-overdue' : 'badge-borrowed'}`}>
                        {l.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: OVERDUE LIST */}
      {activeTab === 'overdue' && (
        <div className="glass-panel">
          <h3 style={{ marginTop: 0, color: '#f87171' }}>Overdue Loans & Action Required</h3>
          {overdue.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)' }}>No loans are currently overdue. All circulation is within due dates.</p>
          ) : (
            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Student Name</th>
                    <th>Book Title</th>
                    <th>Barcode</th>
                    <th>Due Date</th>
                    <th>Projected Overdue Fine</th>
                  </tr>
                </thead>
                <tbody>
                  {overdue.map((l) => (
                    <tr key={l.id}>
                      <td style={{ fontWeight: 600 }}>{l.user_name}</td>
                      <td>{l.book_title}</td>
                      <td style={{ fontFamily: 'monospace' }}>{l.barcode}</td>
                      <td style={{ color: '#f87171', fontWeight: 600 }}>{new Date(l.due_date).toLocaleDateString()}</td>
                      <td style={{ color: '#f87171', fontWeight: 700 }}>${l.fine.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: RESERVATIONS */}
      {activeTab === 'reservations' && (
        <div className="glass-panel">
          <h3 style={{ marginTop: 0 }}>All Book Holds & Reservations</h3>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Student Name</th>
                  <th>Book Title</th>
                  <th>Reservation Date</th>
                  <th>Expiry Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.user_name}</td>
                    <td>{r.book_title}</td>
                    <td>{new Date(r.reservation_date).toLocaleDateString()}</td>
                    <td>{r.expiry_date ? new Date(r.expiry_date).toLocaleDateString() : 'N/A'}</td>
                    <td>
                      <span className={`badge ${r.status === 'PENDING' ? 'badge-pending' : 'badge-available'}`}>
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: FINES DESK */}
      {activeTab === 'fines' && (
        <div className="glass-panel">
          <h3 style={{ marginTop: 0 }}>Library Fines Ledger</h3>
          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Reason</th>
                  <th>Amount</th>
                  <th>Issued</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {fines.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{f.user_name}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{f.user_email}</div>
                    </td>
                    <td>{f.reason}</td>
                    <td style={{ fontWeight: 700 }}>${f.amount.toFixed(2)}</td>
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
                          style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                          onClick={() => handlePayFine(f.id)}
                        >
                          Mark Paid
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
