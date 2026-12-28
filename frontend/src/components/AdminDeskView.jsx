import React, { useState, useEffect, useCallback } from 'react';
import {
  BookPlus,
  BookOpen,
  ClipboardList,
  CreditCard,
  Users,
  BarChart3,
  Compass,
  Edit3,
  Trash2,
  Plus
} from 'lucide-react';
import PageHeader from './ui/PageHeader';
import AdminDomainsPanel from './AdminDomainsPanel';
import StatusBadge from './ui/StatusBadge';
import StatTile from './ui/StatTile';
import Modal from './ui/Modal';
import {
  LoadingState,
  EmptyState,
  ErrorState,
  AlertBanner,
  ConfirmDialog
} from './ui/StateFeedback';
import {
  getBooks,
  getCategories,
  getAuthors,
  createBook,
  updateBook,
  addBookCopy,
  deleteBook,
  getAllLoans,
  getOverdueLoans,
  returnBook,
  getAllReservations,
  getAllFines,
  payFine,
  getUsers,
  getAnalyticsSummary
} from '../api';
import { formatDateReadable, formatPaperTitle } from '../utils/formatters';

export default function AdminDeskView() {
  const [activeTab, setActiveTab] = useState('inventory'); // 'inventory' | 'circulation' | 'fines' | 'users' | 'reporting'
  const [categories, setCategories] = useState([]);
  const [authors, setAuthors] = useState([]);
  const [booksList, setBooksList] = useState([]);
  const [loans, setLoans] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [fines, setFines] = useState([]);
  const [unpaidOnlyFines, setUnpaidOnlyFines] = useState(false);
  const [usersList, setUsersList] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  // Add New Book form
  const [title, setTitle] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [isbn, setIsbn] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [authorIds, setAuthorIds] = useState([]);
  const [publisher, setPublisher] = useState('');
  const [edition, setEdition] = useState('');
  const [description, setDescription] = useState('');
  const [initialCopies, setInitialCopies] = useState(3);

  // Add Copy form
  const [copyBookId, setCopyBookId] = useState('');
  const [copyBarcode, setCopyBarcode] = useState('');
  const [copyLocation, setCopyLocation] = useState('Main Stack Shelf A-1');

  // Edit Book modal
  const [editingBook, setEditingBook] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  // Confirm Dialog
  const [confirmState, setConfirmState] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cats, auths, books, allLns, overLns, allRes, allFns, allUsers, anData] =
        await Promise.all([
          getCategories(),
          getAuthors(),
          getBooks({ limit: 150 }),
          getAllLoans(true),
          getOverdueLoans(),
          getAllReservations(),
          getAllFines(false),
          getUsers().catch(() => []),
          getAnalyticsSummary()
        ]);

      setCategories(cats || []);
      setAuthors(auths || []);
      setBooksList(books || []);
      setLoans(allLns || []);
      setOverdue(overLns || []);
      setReservations(allRes || []);
      setFines(allFns || []);
      setUsersList(allUsers || []);
      setAnalytics(anData || null);

      if (cats?.length > 0) {
        setCategoryId((prev) => prev || String(cats[0].id));
      }
      if (books?.length > 0) {
        setCopyBookId((prev) => prev || String(books[0].id));
      }
    } catch (err) {
      setError(err.message || 'Unable to load librarian operations data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { loadData(); }, 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const handleCreateBook = async (e) => {
    e.preventDefault();
    setActionMsg('');
    setActionError('');
    try {
      const newBook = await createBook({
        title: title.trim(),
        year: parseInt(year, 10),
        isbn: isbn.trim() || null,
        category_id: parseInt(categoryId, 10),
        author_ids: authorIds.map((id) => parseInt(id, 10)),
        publisher: publisher.trim() || null,
        edition: edition.trim() || null,
        description: description.trim() || null,
        initial_copies: parseInt(initialCopies, 10) || 1
      });
      setActionMsg(`Added "${newBook.title}" with ${initialCopies} physical copies.`);
      setTitle('');
      setIsbn('');
      setPublisher('');
      setEdition('');
      setDescription('');
      setAuthorIds([]);
      await loadData();
    } catch (err) {
      setActionError(err.message || 'Failed to create book.');
    }
  };

  const handleAddCopy = async (e) => {
    e.preventDefault();
    setActionMsg('');
    setActionError('');
    try {
      await addBookCopy(parseInt(copyBookId, 10), {
        available: true,
        status: 'AVAILABLE',
        barcode: copyBarcode.trim() || null,
        location: copyLocation.trim() || 'Main Stack'
      });
      setActionMsg('Physical copy registered in inventory.');
      setCopyBarcode('');
      await loadData();
    } catch (err) {
      setActionError(err.message || 'Failed to register physical copy.');
    }
  };

  const handleSaveBookEdit = async (e) => {
    e.preventDefault();
    if (!editingBook) return;
    setEditSaving(true);
    setActionError('');
    try {
      const updated = await updateBook(editingBook.id, {
        title: editingBook.title,
        year: parseInt(editingBook.year, 10),
        isbn: editingBook.isbn || null,
        publisher: editingBook.publisher || null,
        edition: editingBook.edition || null,
        description: editingBook.description || null,
        category_id: editingBook.category_id ? parseInt(editingBook.category_id, 10) : undefined
      });
      setActionMsg(`Updated catalogue record "${updated.title}".`);
      setEditingBook(null);
      await loadData();
    } catch (err) {
      setActionError(err.message || 'Failed to update book.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    setActionMsg('');
    setActionError('');
    try {
      let res;
      if (confirmState.type === 'deactivate_book') {
        res = await deleteBook(confirmState.item.id);
      } else if (confirmState.type === 'return_loan') {
        res = await returnBook(confirmState.item.id);
      } else if (confirmState.type === 'pay_fine') {
        res = await payFine(confirmState.item.id);
      }
      setActionMsg(res?.message || 'Operation completed.');
      setConfirmState(null);
      await loadData();
    } catch (err) {
      setActionError(err.message || 'Operation failed.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const displayedFines = unpaidOnlyFines
    ? fines.filter((f) => f.status === 'UNPAID')
    : fines;

  const tabs = [
    { id: 'inventory', label: 'Inventory & Catalogue', count: booksList.length, icon: BookOpen },
    { id: 'circulation', label: 'Circulation & Holds', count: loans.length, icon: ClipboardList },
    { id: 'fines', label: 'Fines Ledger', count: fines.filter((f) => f.status === 'UNPAID').length, icon: CreditCard },
    { id: 'users', label: 'Member Directory', count: usersList.length, icon: Users },
    { id: 'domains', label: 'Domains & Analytics', icon: Compass },
    { id: 'reporting', label: 'Reporting', icon: BarChart3 }
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Librarian & Administrator Console"
        title="Librarian Operations"
        subtitle="Manage physical catalogue acquisitions, copy inventory, borrower circulation, reservations, member accounts, and collection reporting."
      />

      <AlertBanner type="success" message={actionMsg} onDismiss={() => setActionMsg('')} />
      <AlertBanner type="error" message={actionError} onDismiss={() => setActionError('')} />

      <div style={{ marginBottom: '20px' }}>
        <div className="segmented-tabs" role="tablist" aria-label="Librarian desk modules">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`segmented-tab ${isActive ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && <span className="pill-count">{tab.count}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading librarian console..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <>
          {/* ================= TAB 1: INVENTORY & CATALOGUE ================= */}
          {activeTab === 'inventory' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="dashboard-split" style={{ marginBottom: 0 }}>
                <section className="surface-card">
                  <div className="section-header">
                    <h2 className="section-title">
                      <BookPlus size={17} color="var(--color-primary)" />
                      Acquire New Book Title
                    </h2>
                  </div>

                  <form onSubmit={handleCreateBook}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="new-book-title">Book Title *</label>
                      <input
                        id="new-book-title"
                        type="text"
                        required
                        className="form-control"
                        placeholder="e.g. Artificial Intelligence: A Modern Approach"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </div>

                    <div className="form-grid-2">
                      <div className="form-group">
                        <label className="form-label" htmlFor="new-book-cat">Category *</label>
                        <select
                          id="new-book-cat"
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
                        <label className="form-label" htmlFor="new-book-year">Publication Year</label>
                        <input
                          id="new-book-year"
                          type="number"
                          className="form-control"
                          value={year}
                          onChange={(e) => setYear(e.target.value)}
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label" htmlFor="new-book-isbn">ISBN</label>
                        <input
                          id="new-book-isbn"
                          type="text"
                          className="form-control"
                          placeholder="978-0134610993"
                          value={isbn}
                          onChange={(e) => setIsbn(e.target.value)}
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label" htmlFor="new-book-copies">Initial Copies</label>
                        <input
                          id="new-book-copies"
                          type="number"
                          min="1"
                          max="20"
                          className="form-control"
                          value={initialCopies}
                          onChange={(e) => setInitialCopies(e.target.value)}
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label" htmlFor="new-book-pub">Publisher</label>
                        <input
                          id="new-book-pub"
                          type="text"
                          className="form-control"
                          placeholder="MIT Press / Pearson"
                          value={publisher}
                          onChange={(e) => setPublisher(e.target.value)}
                        />
                      </div>

                      <div className="form-group">
                        <label className="form-label" htmlFor="new-book-ed">Edition</label>
                        <input
                          id="new-book-ed"
                          type="text"
                          className="form-control"
                          placeholder="4th Edition"
                          value={edition}
                          onChange={(e) => setEdition(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="new-book-authors">Author(s)</label>
                      <select
                        id="new-book-authors"
                        multiple
                        className="form-control"
                        style={{ height: '90px' }}
                        value={authorIds}
                        onChange={(e) =>
                          setAuthorIds(Array.from(e.target.selectedOptions, (opt) => opt.value))
                        }
                      >
                        {authors.map((a) => (
                          <option key={a.id} value={a.id}>{a.name}</option>
                        ))}
                      </select>
                      <span className="form-hint">Hold Ctrl / Cmd to select multiple authors.</span>
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="new-book-desc">Synopsis</label>
                      <textarea
                        id="new-book-desc"
                        className="form-control"
                        rows="2"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                      />
                    </div>

                    <button type="submit" className="btn btn-primary">
                      <Plus size={15} />
                      Save Book &amp; Generate Barcodes
                    </button>
                  </form>
                </section>

                <section className="surface-card">
                  <div className="section-header">
                    <h2 className="section-title">Register Physical Copy</h2>
                  </div>

                  <form onSubmit={handleAddCopy}>
                    <div className="form-group">
                      <label className="form-label" htmlFor="copy-book-select">Select Title</label>
                      <select
                        id="copy-book-select"
                        className="form-control"
                        value={copyBookId}
                        onChange={(e) => setCopyBookId(e.target.value)}
                      >
                        {booksList.map((b) => (
                          <option key={b.id} value={b.id}>{b.title}</option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="copy-barcode-input">Barcode (Auto-generated if blank)</label>
                      <input
                        id="copy-barcode-input"
                        type="text"
                        className="form-control"
                        placeholder="e.g. BC-0001-005"
                        value={copyBarcode}
                        onChange={(e) => setCopyBarcode(e.target.value)}
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label" htmlFor="copy-loc-input">Shelf Location</label>
                      <input
                        id="copy-loc-input"
                        type="text"
                        className="form-control"
                        value={copyLocation}
                        onChange={(e) => setCopyLocation(e.target.value)}
                      />
                    </div>

                    <button type="submit" className="btn btn-secondary" style={{ width: '100%' }}>
                      <Plus size={15} />
                      Add Copy to Shelf
                    </button>
                  </form>
                </section>
              </div>

              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Active Catalogue Titles ({booksList.length})</h2>
                    <p className="section-subtitle">Edit bibliographic details or deactivate unused titles</p>
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Title</th>
                        <th>Category</th>
                        <th>Year</th>
                        <th>ISBN</th>
                        <th>Copies</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {booksList.map((b) => (
                        <tr key={b.id}>
                          <td style={{ fontWeight: 600 }}>{b.title}</td>
                          <td>{b.category?.name || 'Uncategorized'}</td>
                          <td>{b.year}</td>
                          <td className="mono">{b.isbn || '—'}</td>
                          <td>
                            <StatusBadge
                              status={b.available_copies_count > 0 ? 'AVAILABLE' : 'CHECKED_OUT'}
                              label={`${b.available_copies_count} / ${b.total_copies_count}`}
                            />
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  setEditingBook({
                                    ...b,
                                    category_id: b.category?.id || ''
                                  })
                                }
                              >
                                <Edit3 size={13} />
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() =>
                                  setConfirmState({
                                    type: 'deactivate_book',
                                    item: b,
                                    tone: 'danger',
                                    title: 'Deactivate Book Title',
                                    message: `Deactivate "${b.title}" from the active catalogue? Books with active loans cannot be deactivated.`,
                                    confirmLabel: 'Deactivate'
                                  })
                                }
                              >
                                <Trash2 size={13} />
                                Deactivate
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* ================= TAB 2: CIRCULATION & HOLDS ================= */}
          {activeTab === 'circulation' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Overdue Loans ({overdue.length})</h2>
                    <p className="section-subtitle">Borrowers past due date with projected overdue fines</p>
                  </div>
                </div>
                {overdue.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                    No overdue loans at present.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Borrower</th>
                          <th>Book Title</th>
                          <th>Barcode</th>
                          <th>Due Date</th>
                          <th>Projected Fine</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overdue.map((l) => (
                          <tr key={l.id}>
                            <td style={{ fontWeight: 600 }}>{l.user_name}</td>
                            <td>{l.book_title}</td>
                            <td className="mono">{l.barcode}</td>
                            <td style={{ color: 'var(--status-danger-text)', fontWeight: 600 }}>
                              {formatDateReadable(l.due_date)}
                            </td>
                            <td style={{ color: 'var(--status-danger-text)', fontWeight: 700 }}>
                              ${l.fine.toFixed(2)}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() =>
                                  setConfirmState({
                                    type: 'return_loan',
                                    item: l,
                                    title: 'Check In Returned Copy',
                                    message: `Mark "${l.book_title}" borrowed by ${l.user_name} as returned?`,
                                    confirmLabel: 'Mark Returned'
                                  })
                                }
                              >
                                Mark Returned
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="surface-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">All Active Loans ({loans.length})</h2>
                    <p className="section-subtitle">Currently checked-out physical copies across all members</p>
                  </div>
                </div>
                {loans.length === 0 ? (
                  <EmptyState icon={ClipboardList} title="No active loans" description="No books are currently checked out." />
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Borrower</th>
                          <th>Book Title</th>
                          <th>Barcode</th>
                          <th>Borrowed</th>
                          <th>Due Date</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loans.map((l) => (
                          <tr key={l.id}>
                            <td style={{ fontWeight: 600 }}>{l.user_name}</td>
                            <td>{l.book_title}</td>
                            <td className="mono">{l.barcode}</td>
                            <td>{formatDateReadable(l.borrow_date)}</td>
                            <td>{formatDateReadable(l.due_date)}</td>
                            <td><StatusBadge status={l.status} /></td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  setConfirmState({
                                    type: 'return_loan',
                                    item: l,
                                    title: 'Check In Returned Copy',
                                    message: `Record return of "${l.book_title}" (${l.barcode}) from ${l.user_name}?`,
                                    confirmLabel: 'Mark Returned'
                                  })
                                }
                              >
                                Mark Returned
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="surface-card">
                <div className="section-header">
                  <h2 className="section-title">Reservations Queue ({reservations.length})</h2>
                </div>
                {reservations.length === 0 ? (
                  <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                    No book reservations recorded.
                  </p>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Book Title</th>
                          <th>Reserved On</th>
                          <th>Expiry</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reservations.map((r) => (
                          <tr key={r.id}>
                            <td style={{ fontWeight: 600 }}>{r.user_name}</td>
                            <td>{r.book_title}</td>
                            <td>{formatDateReadable(r.reservation_date)}</td>
                            <td>{formatDateReadable(r.expiry_date)}</td>
                            <td><StatusBadge status={r.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ================= TAB 3: FINES LEDGER ================= */}
          {activeTab === 'fines' && (
            <section className="surface-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title">Library Fines Ledger</h2>
                  <p className="section-subtitle">Track and settle member overdue charges</p>
                </div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={unpaidOnlyFines}
                    onChange={(e) => setUnpaidOnlyFines(e.target.checked)}
                  />
                  Unpaid Only
                </label>
              </div>

              {displayedFines.length === 0 ? (
                <EmptyState icon={CreditCard} title="No fines matching filter" description="No fine records found." />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Reason</th>
                        <th>Amount</th>
                        <th>Issued</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedFines.map((f) => (
                        <tr key={f.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{f.user_name}</div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{f.user_email}</div>
                          </td>
                          <td>{f.reason}</td>
                          <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>${f.amount.toFixed(2)}</td>
                          <td>{formatDateReadable(f.issue_date)}</td>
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
                                    title: 'Record Fine Settlement',
                                    message: `Mark $${f.amount.toFixed(2)} fine for ${f.user_name} as PAID?`,
                                    confirmLabel: 'Mark Paid'
                                  })
                                }
                              >
                                Mark Paid
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                Paid {formatDateReadable(f.paid_date)}
                              </span>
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

          {/* ================= TAB 4: MEMBER DIRECTORY ================= */}
          {activeTab === 'users' && (
            <section className="surface-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title">Registered Library Members ({usersList.length})</h2>
                  <p className="section-subtitle">Students, faculty researchers, and library staff accounts</p>
                </div>
              </div>

              {usersList.length === 0 ? (
                <EmptyState icon={Users} title="No user records available" description="Unable to retrieve registered members." />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Department</th>
                        <th>Status</th>
                        <th>Joined</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersList.map((u) => (
                        <tr key={u.id}>
                          <td style={{ fontWeight: 600 }}>{u.name}</td>
                          <td className="mono">{u.email}</td>
                          <td><StatusBadge status={u.role} /></td>
                          <td>{u.department || <span style={{ color: 'var(--text-muted)' }}>Not specified</span>}</td>
                          <td>
                            <StatusBadge
                              status={u.status === 'suspended' ? 'OVERDUE' : 'AVAILABLE'}
                              label={u.status || 'active'}
                            />
                          </td>
                          <td>{formatDateReadable(u.join_date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* ================= TAB 4B: DOMAINS & REVIEW (M3-M5 & M9D) ================= */}
          {activeTab === 'domains' && <AdminDomainsPanel />}

          {/* ================= TAB 5: LIBRARY REPORTING ================= */}
          {activeTab === 'reporting' && analytics && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div className="stats-grid" style={{ marginBottom: 0 }}>
                <StatTile label="Active Catalogue Titles" value={analytics.total_books} subtext={`${analytics.available_copies} copies available`} icon={BookOpen} />
                <StatTile label="Indexed Papers" value={analytics.total_papers} subtext="Research repository" icon={BarChart3} tone="ai" />
                <StatTile label="Active Loans" value={analytics.active_loans} subtext={`${analytics.overdue_loans} overdue`} icon={ClipboardList} tone={analytics.overdue_loans > 0 ? 'danger' : 'primary'} />
                <StatTile label="Unpaid Fines Total" value={`$${analytics.unpaid_fines_total.toFixed(2)}`} subtext={`${analytics.total_users} total members`} icon={CreditCard} tone="gold" />
              </div>

              <div className="cards-grid-2col">
                <section className="surface-card">
                  <div className="section-header">
                    <h2 className="section-title">Most Borrowed Books</h2>
                  </div>
                  {analytics.most_borrowed_books?.length > 0 ? (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Book Title</th>
                            <th>Total Borrows</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.most_borrowed_books.map((b) => (
                            <tr key={b.id}>
                              <td style={{ fontWeight: 500 }}>{b.title}</td>
                              <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{b.borrows}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>No borrowing transactions recorded yet.</p>
                  )}
                </section>

                <section className="surface-card">
                  <div className="section-header">
                    <h2 className="section-title">Most Viewed Research Papers</h2>
                  </div>
                  {analytics.most_viewed_papers?.length > 0 ? (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Publication Title</th>
                            <th>Recorded Views</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.most_viewed_papers.map((p) => (
                            <tr key={p.id}>
                              <td style={{ fontWeight: 500 }}>{formatPaperTitle(p.title).display}</td>
                              <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{p.views}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>No paper view interactions recorded yet.</p>
                  )}
                </section>
              </div>
            </div>
          )}
        </>
      )}

      {/* Edit Book Modal */}
      <Modal
        isOpen={Boolean(editingBook)}
        onClose={() => setEditingBook(null)}
        title="Edit Book Metadata"
        subtitle={editingBook ? `Record #${editingBook.id}` : ''}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditingBook(null)} disabled={editSaving}>
              Cancel
            </button>
            <button type="submit" form="edit-book-form" className="btn btn-primary" disabled={editSaving}>
              {editSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </>
        }
      >
        {editingBook && (
          <form id="edit-book-form" onSubmit={handleSaveBookEdit}>
            <div className="form-group">
              <label className="form-label" htmlFor="edit-book-title">Title *</label>
              <input
                id="edit-book-title"
                type="text"
                required
                className="form-control"
                value={editingBook.title || ''}
                onChange={(e) => setEditingBook({ ...editingBook, title: e.target.value })}
              />
            </div>

            <div className="form-grid-2">
              <div className="form-group">
                <label className="form-label" htmlFor="edit-book-year">Year</label>
                <input
                  id="edit-book-year"
                  type="number"
                  className="form-control"
                  value={editingBook.year || ''}
                  onChange={(e) => setEditingBook({ ...editingBook, year: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-book-cat">Category</label>
                <select
                  id="edit-book-cat"
                  className="form-control"
                  value={editingBook.category_id || ''}
                  onChange={(e) => setEditingBook({ ...editingBook, category_id: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-book-isbn">ISBN</label>
                <input
                  id="edit-book-isbn"
                  type="text"
                  className="form-control"
                  value={editingBook.isbn || ''}
                  onChange={(e) => setEditingBook({ ...editingBook, isbn: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-book-pub">Publisher</label>
                <input
                  id="edit-book-pub"
                  type="text"
                  className="form-control"
                  value={editingBook.publisher || ''}
                  onChange={(e) => setEditingBook({ ...editingBook, publisher: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="edit-book-ed">Edition</label>
              <input
                id="edit-book-ed"
                type="text"
                className="form-control"
                value={editingBook.edition || ''}
                onChange={(e) => setEditingBook({ ...editingBook, edition: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="edit-book-desc">Synopsis</label>
              <textarea
                id="edit-book-desc"
                className="form-control"
                rows="3"
                value={editingBook.description || ''}
                onChange={(e) => setEditingBook({ ...editingBook, description: e.target.value })}
              />
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        tone={confirmState?.tone || 'primary'}
        loading={confirmBusy}
        onConfirm={handleConfirmedAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
