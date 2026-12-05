import React from 'react';
import { BookOpen, Bookmark, Check } from 'lucide-react';
import StatusBadge from './StatusBadge';

export default function BookCard({ book, onOpenDetail, onBorrow, onReserve, busyId = null }) {
  const availableCount = book.available_copies_count ?? 0;
  const totalCount = book.total_copies_count ?? 0;
  const hasAvailable = availableCount > 0;
  const isBusy = busyId === book.id;

  const authorText =
    book.authors && book.authors.length > 0
      ? book.authors.map((a) => a.name).join(', ')
      : 'Author metadata unavailable';

  const monogram = (book.title || 'BK')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <article className="book-card">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <StatusBadge
            status={hasAvailable ? 'AVAILABLE' : 'CHECKED_OUT'}
            label={`${availableCount} of ${totalCount} Available`}
          />
          <span className="paper-year">{book.year}</span>
        </div>

        <div className="book-card-header">
          <div className="book-spine-cover" aria-hidden="true">
            {book.cover_url ? (
              <img src={book.cover_url} alt={book.title} />
            ) : (
              <>
                <span className="book-spine-monogram">{monogram}</span>
                <span className="book-spine-year">{book.year}</span>
              </>
            )}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="book-card-title">{book.title}</h3>
            <p className="book-card-authors">{authorText}</p>
          </div>
        </div>

        <div className="book-meta-list">
          <div className="book-meta-row">
            <span>Category</span>
            <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
              {book.category?.name || 'Uncategorized'}
            </span>
          </div>
          {book.publisher && (
            <div className="book-meta-row">
              <span>Publisher</span>
              <span style={{ color: 'var(--text-primary)' }}>{book.publisher}</span>
            </div>
          )}
          {book.edition && (
            <div className="book-meta-row">
              <span>Edition</span>
              <span style={{ color: 'var(--text-primary)' }}>{book.edition}</span>
            </div>
          )}
          {book.isbn && (
            <div className="book-meta-row">
              <span>ISBN</span>
              <span className="mono" style={{ color: 'var(--text-primary)' }}>{book.isbn}</span>
            </div>
          )}
        </div>
      </div>

      <div className="book-card-footer">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ flex: 1 }}
          onClick={() => onOpenDetail(book.id)}
        >
          <BookOpen size={14} />
          Details
        </button>

        {hasAvailable ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ flex: 1 }}
            disabled={isBusy}
            onClick={() => onBorrow(book.id)}
          >
            <Check size={14} />
            {isBusy ? 'Issuing...' : 'Borrow Copy'}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-warning btn-sm"
            style={{ flex: 1 }}
            disabled={isBusy}
            onClick={() => onReserve(book.id)}
          >
            <Bookmark size={14} />
            {isBusy ? 'Placing...' : 'Place Hold'}
          </button>
        )}
      </div>
    </article>
  );
}
