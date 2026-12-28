import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { BookOpen } from 'lucide-react';
import PageHeader from './ui/PageHeader';
import SearchBar from './ui/SearchBar';
import FilterBar from './ui/FilterBar';
import BookCard from './ui/BookCard';
import BookDetailModal from './BookDetailModal';
import { LoadingState, EmptyState, ErrorState, AlertBanner } from './ui/StateFeedback';
import { getBooks, getCategories, getBookDetail, borrowBook, reserveBook } from '../api';

export default function BookCatalogView({ user, onOpenAuth }) {
  const [books, setBooks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('all'); // 'all' | 'available' | 'unavailable'
  const [sortBy, setSortBy] = useState('title'); // 'title' | 'year_desc' | 'copies_desc'

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedBook, setSelectedBook] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [busyBookId, setBusyBookId] = useState(null);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  const fetchCategories = useCallback(async () => {
    try {
      const cats = await getCategories();
      setCategories(cats || []);
    } catch {
      // Categories filter remains optional if call fails
    }
  }, []);

  const fetchBooks = useCallback(async (overrideSearch = null) => {
    setLoading(true);
    setError('');
    try {
      const data = await getBooks({
        search: overrideSearch !== null ? overrideSearch : appliedSearch,
        category_id: selectedCategory ? parseInt(selectedCategory, 10) : undefined,
        available_only: availabilityFilter === 'available'
      });
      setBooks(data || []);
    } catch (err) {
      setError(err.message || 'Unable to load the book catalogue.');
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, selectedCategory, availabilityFilter]);

  useEffect(() => {
    const t = setTimeout(() => { fetchCategories(); }, 0);
    return () => clearTimeout(t);
  }, [fetchCategories]);

  useEffect(() => {
    const t = setTimeout(() => { fetchBooks(); }, 0);
    return () => clearTimeout(t);
  }, [fetchBooks]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setAppliedSearch(search);
  };

  const handleClearSearch = () => {
    setSearch('');
    setAppliedSearch('');
  };

  const handleResetFilters = () => {
    setSearch('');
    setAppliedSearch('');
    setSelectedCategory('');
    setAvailabilityFilter('all');
    setSortBy('title');
  };

  const handleOpenDetail = async (bookId) => {
    setModalLoading(true);
    setActionError('');
    try {
      const detail = await getBookDetail(bookId);
      setSelectedBook(detail);
    } catch (err) {
      setActionError(err.message || 'Could not load book details.');
    } finally {
      setModalLoading(false);
    }
  };

  const handleBorrow = async (bookId) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setBusyBookId(bookId);
    setActionMsg('');
    setActionError('');
    try {
      const res = await borrowBook(bookId);
      setActionMsg(res.message);
      await fetchBooks();
      if (selectedBook && selectedBook.id === bookId) {
        const refreshed = await getBookDetail(bookId);
        setSelectedBook(refreshed);
      }
    } catch (err) {
      setActionError(err.message || 'Failed to borrow copy.');
    } finally {
      setBusyBookId(null);
    }
  };

  const handleReserve = async (bookId) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setBusyBookId(bookId);
    setActionMsg('');
    setActionError('');
    try {
      const res = await reserveBook(bookId);
      setActionMsg(`Reservation placed successfully (Hold #${res.id}).`);
      await fetchBooks();
    } catch (err) {
      setActionError(err.message || 'Failed to place reservation.');
    } finally {
      setBusyBookId(null);
    }
  };

  const displayedBooks = useMemo(() => {
    let list = [...books];
    if (availabilityFilter === 'unavailable') {
      list = list.filter((b) => (b.available_copies_count ?? 0) === 0);
    }
    list.sort((a, b) => {
      if (sortBy === 'year_desc') return (b.year || 0) - (a.year || 0);
      if (sortBy === 'copies_desc') return (b.available_copies_count || 0) - (a.available_copies_count || 0);
      return (a.title || '').localeCompare(b.title || '');
    });
    return list;
  }, [books, availabilityFilter, sortBy]);

  const hasActiveFilters = Boolean(search || selectedCategory || availabilityFilter !== 'all');

  return (
    <div>
      <PageHeader
        eyebrow="Library Holdings"
        title="Academic Book Catalogue"
        subtitle="Search physical holdings by title, author, ISBN, or subject category. Inspect copy barcodes and borrow or reserve directly."
      />

      <AlertBanner type="success" message={actionMsg} onDismiss={() => setActionMsg('')} />
      <AlertBanner type="error" message={actionError} onDismiss={() => setActionError('')} />

      <div className="toolbar-panel">
        <SearchBar
          value={search}
          onChange={setSearch}
          onSubmit={handleSearchSubmit}
          onClear={handleClearSearch}
          placeholder="Search by book title, author name, or ISBN..."
          buttonLabel="Search"
          loading={loading}
          ariaLabel="Search book catalogue"
        />

        <FilterBar
          hasActiveFilters={hasActiveFilters}
          onReset={handleResetFilters}
          resultSummary={`${displayedBooks.length} ${displayedBooks.length === 1 ? 'title' : 'titles'} shown`}
        >
          <div className="filter-group">
            <label className="filter-label" htmlFor="cat-filter">Category</label>
            <select
              id="cat-filter"
              className="select-control"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="avail-filter">Availability</label>
            <select
              id="avail-filter"
              className="select-control"
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
            >
              <option value="all">All Holdings</option>
              <option value="available">Available Now</option>
              <option value="unavailable">Checked Out Only</option>
            </select>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="sort-books">Sort</label>
            <select
              id="sort-books"
              className="select-control"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="title">Title (A–Z)</option>
              <option value="year_desc">Publication Year (Newest)</option>
              <option value="copies_desc">Most Available Copies</option>
            </select>
          </div>
        </FilterBar>
      </div>

      {loading ? (
        <LoadingState message="Loading academic catalogue..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => fetchBooks()} />
      ) : displayedBooks.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No catalogue titles match your query"
          description="Try broadening your search terms, clearing category constraints, or viewing checked-out holdings."
          action={
            hasActiveFilters ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleResetFilters}>
                Reset all filters
              </button>
            ) : null
          }
        />
      ) : (
        <div className="cards-grid">
          {displayedBooks.map((book) => (
            <BookCard
              key={book.id}
              book={book}
              busyId={busyBookId}
              onOpenDetail={handleOpenDetail}
              onBorrow={handleBorrow}
              onReserve={handleReserve}
            />
          ))}
        </div>
      )}

      <BookDetailModal
        book={selectedBook}
        loading={modalLoading}
        busy={Boolean(selectedBook && busyBookId === selectedBook.id)}
        onClose={() => setSelectedBook(null)}
        onBorrow={handleBorrow}
        onReserve={handleReserve}
      />
    </div>
  );
}
