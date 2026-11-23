import React, { useState, useEffect } from 'react';
import { getBooks, getCategories, getBookDetail, borrowBook, reserveBook } from '../api';

export default function BookCatalogView({ user, onOpenAuth }) {
  const [books, setBooks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [search, setSearch] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedBook, setSelectedBook] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  const fetchBooks = async () => {
    setLoading(true);
    try {
      const data = await getBooks({
        search,
        category_id: selectedCategory,
        available_only: availableOnly
      });
      setBooks(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const cats = await getCategories();
      setCategories(cats);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  useEffect(() => {
    fetchBooks();
  }, [selectedCategory, availableOnly]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchBooks();
  };

  const handleOpenDetail = async (bookId) => {
    setModalLoading(true);
    setActionMsg('');
    setActionError('');
    try {
      const detail = await getBookDetail(bookId);
      setSelectedBook(detail);
    } catch (err) {
      alert(err.message);
    } finally {
      setModalLoading(false);
    }
  };

  const handleBorrow = async (bookId) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setActionMsg('');
    setActionError('');
    try {
      const res = await borrowBook(bookId);
      setActionMsg(res.message);
      fetchBooks();
      if (selectedBook) handleOpenDetail(bookId);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleReserve = async (bookId) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setActionMsg('');
    setActionError('');
    try {
      const res = await reserveBook(bookId);
      setActionMsg(`Reservation placed successfully! (ID: ${res.id})`);
      fetchBooks();
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h2 style={{ fontSize: '1.8rem', margin: '0 0 8px 0' }}>Academic Book Catalogue</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          Explore physical library inventory, check shelf availability, borrow copies, or reserve textbooks.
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

      {/* Search & Filter Bar */}
      <form onSubmit={handleSearchSubmit} className="search-container">
        <input
          type="text"
          className="search-input"
          placeholder="Search by book title, author name, or ISBN..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="submit" className="search-btn">Search Catalog</button>
      </form>

      {/* Category Pills & Toggle */}
      <div className="filter-bar">
        <button
          className={`filter-pill ${selectedCategory === null ? 'active' : ''}`}
          onClick={() => setSelectedCategory(null)}
        >
          All Categories
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            className={`filter-pill ${selectedCategory === c.id ? 'active' : ''}`}
            onClick={() => setSelectedCategory(c.id)}
          >
            {c.name}
          </button>
        ))}
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginLeft: 'auto', fontSize: '0.88rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
          />
          Available Copies Only
        </label>
      </div>

      {/* Books Grid */}
      {loading ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '40px' }}>Loading catalog...</div>
      ) : books.length === 0 ? (
        <div className="glass-panel" style={{ textAlign: 'center', padding: '40px', color: 'var(--text-secondary)' }}>
          No books found matching your criteria. Try adjusting your search query or filters.
        </div>
      ) : (
        <div className="grid-container">
          {books.map((b) => {
            const hasAvailable = b.available_copies_count > 0;
            return (
              <div key={b.id} className="card glass-panel">
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span className={`badge ${hasAvailable ? 'badge-available' : 'badge-overdue'}`}>
                      {b.available_copies_count} of {b.total_copies_count} Available
                    </span>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Year {b.year}
                    </span>
                  </div>

                  <h3 style={{ margin: '0 0 6px 0', fontSize: '1.2rem', color: '#f8fafc' }}>
                    {b.title}
                  </h3>

                  <p style={{ color: '#93c5fd', fontSize: '0.88rem', margin: '0 0 10px 0' }}>
                    By {b.authors?.map(a => a.name).join(', ') || 'Various Authors'}
                  </p>

                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '14px' }}>
                    <div><strong>Category:</strong> {b.category?.name || 'General'}</div>
                    {b.isbn && <div><strong>ISBN:</strong> {b.isbn}</div>}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', marginTop: '10px', paddingTop: '10px', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  <button
                    className="btn-secondary"
                    style={{ flex: 1, fontSize: '0.85rem' }}
                    onClick={() => handleOpenDetail(b.id)}
                  >
                    Details & Inventory
                  </button>
                  {hasAvailable ? (
                    <button
                      className="btn-primary"
                      style={{ flex: 1, fontSize: '0.85rem' }}
                      onClick={() => handleBorrow(b.id)}
                    >
                      Borrow Copy
                    </button>
                  ) : (
                    <button
                      className="btn-secondary"
                      style={{ flex: 1, fontSize: '0.85rem', borderColor: '#f59e0b', color: '#fbbf24' }}
                      onClick={() => handleReserve(b.id)}
                    >
                      Reserve Book
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Book Detail & Copy Inventory Modal */}
      {selectedBook && (
        <div className="modal-overlay" onClick={() => setSelectedBook(null)}>
          <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedBook(null)}>&times;</button>
            <div style={{ marginBottom: '16px' }}>
              <span className={`badge ${selectedBook.available_copies_count > 0 ? 'badge-available' : 'badge-overdue'}`}>
                {selectedBook.available_copies_count} of {selectedBook.total_copies_count} Available
              </span>
            </div>
            <h2 style={{ marginTop: 0, marginBottom: '6px' }}>{selectedBook.title}</h2>
            <p style={{ color: '#93c5fd', margin: '0 0 12px 0' }}>
              By {selectedBook.authors?.map(a => a.name).join(', ')}
            </p>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '12px 16px', borderRadius: '10px', marginBottom: '20px', fontSize: '0.9rem' }}>
              <div><strong>Category:</strong> {selectedBook.category?.name}</div>
              <div><strong>Publication Year:</strong> {selectedBook.year}</div>
              {selectedBook.isbn && <div><strong>ISBN:</strong> {selectedBook.isbn}</div>}
              {selectedBook.publisher && <div><strong>Publisher:</strong> {selectedBook.publisher}</div>}
              {selectedBook.edition && <div><strong>Edition:</strong> {selectedBook.edition}</div>}
            </div>

            {selectedBook.description && (
              <div style={{ marginBottom: '20px', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                {selectedBook.description}
              </div>
            )}

            <h3 style={{ fontSize: '1.1rem', marginBottom: '10px' }}>📦 Physical Copy Inventory</h3>
            <div className="table-container" style={{ marginBottom: '24px' }}>
              <table>
                <thead>
                  <tr>
                    <th>Barcode</th>
                    <th>Location</th>
                    <th>Status</th>
                    <th>Availability</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedBook.copies?.map((cp) => (
                    <tr key={cp.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{cp.barcode}</td>
                      <td>{cp.location || 'Main Stack'}</td>
                      <td>
                        <span className={`badge ${cp.available ? 'badge-available' : 'badge-borrowed'}`}>
                          {cp.status}
                        </span>
                      </td>
                      <td>{cp.available ? '✅ Available' : '❌ Checked Out'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              {selectedBook.available_copies_count > 0 ? (
                <button className="btn-primary" onClick={() => handleBorrow(selectedBook.id)}>
                  Issue / Borrow Available Copy
                </button>
              ) : (
                <button className="btn-secondary" style={{ borderColor: '#f59e0b', color: '#fbbf24' }} onClick={() => handleReserve(selectedBook.id)}>
                  Place Hold / Reserve Book
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
