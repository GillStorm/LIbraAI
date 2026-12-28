import React, { useState, useEffect } from 'react';
import { BookOpen, Check, Bookmark } from 'lucide-react';
import Modal from './ui/Modal';
import StatusBadge from './ui/StatusBadge';
import { LoadingState } from './ui/StateFeedback';
import { getDomainsForBook } from '../api';

export default function BookDetailModal({
  book,
  loading = false,
  onClose,
  onBorrow,
  onReserve,
  busy = false
}) {
  const [domainsByBook, setDomainsByBook] = useState({ bookId: null, items: [] });
  useEffect(() => {
    let cancelled = false;
    if (!book?.id) return;
    getDomainsForBook(book.id)
      .then((res) => { if (!cancelled) setDomainsByBook({ bookId: book.id, items: res || [] }); })
      .catch(() => { if (!cancelled) setDomainsByBook({ bookId: book.id, items: [] }); });
    return () => { cancelled = true; };
  }, [book?.id]);
  const domains = book?.id && domainsByBook.bookId === book.id ? domainsByBook.items : [];

  const isOpen = Boolean(book) || loading;
  const hasAvailable = (book?.available_copies_count ?? 0) > 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={book ? book.title : 'Loading book details...'}
      subtitle={
        book
          ? `By ${book.authors?.map((a) => a.name).join(', ') || 'Author metadata unavailable'}`
          : null
      }
      headerExtra={
        book ? (
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <StatusBadge
              status={hasAvailable ? 'AVAILABLE' : 'CHECKED_OUT'}
              label={`${book.available_copies_count} of ${book.total_copies_count} Copies Available`}
            />
            {book.category?.name && <StatusBadge status="CATEGORY" tone="neutral" label={book.category.name} />}
            {domains.map((dm) => (
              <StatusBadge key={dm.domain_id} status="DOMAIN" tone="ai" label={dm.domain_name} />
            ))}
          </div>
        ) : null
      }
      footer={
        book ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            {hasAvailable ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => onBorrow(book.id)}
              >
                <Check size={15} />
                {busy ? 'Issuing copy...' : 'Borrow Available Copy'}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-warning"
                disabled={busy}
                onClick={() => onReserve(book.id)}
              >
                <Bookmark size={15} />
                {busy ? 'Placing hold...' : 'Place Hold / Reserve'}
              </button>
            )}
          </>
        ) : null
      }
    >
      {loading && !book ? (
        <LoadingState message="Loading bibliographic record and physical copies..." />
      ) : book ? (
        <div>
          <div className="meta-detail-grid">
            <div>
              <div className="meta-kv-label">Category</div>
              <div className="meta-kv-value">{book.category?.name || 'Uncategorized'}</div>
            </div>
            <div>
              <div className="meta-kv-label">Publication Year</div>
              <div className="meta-kv-value">{book.year}</div>
            </div>
            <div>
              <div className="meta-kv-label">ISBN</div>
              <div className="meta-kv-value mono">{book.isbn || 'Not recorded'}</div>
            </div>
            <div>
              <div className="meta-kv-label">Publisher</div>
              <div className="meta-kv-value">{book.publisher || 'Not recorded'}</div>
            </div>
            {book.edition && (
              <div>
                <div className="meta-kv-label">Edition</div>
                <div className="meta-kv-value">{book.edition}</div>
              </div>
            )}
          </div>

          {book.description && (
            <div style={{ marginBottom: '20px' }}>
              <h3 style={{ margin: '0 0 6px', fontSize: '0.92rem', fontWeight: 600 }}>Synopsis</h3>
              <p style={{ margin: 0, fontSize: '0.89rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                {book.description}
              </p>
            </div>
          )}

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '10px' }}>
              <BookOpen size={16} color="var(--color-primary)" />
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>
                Physical Copy Inventory ({book.copies?.length || 0})
              </h3>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Barcode</th>
                    <th>Shelf Location</th>
                    <th>Condition / Status</th>
                    <th>Availability</th>
                  </tr>
                </thead>
                <tbody>
                  {book.copies?.map((cp) => (
                    <tr key={cp.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>{cp.barcode || `COPY-${cp.id}`}</td>
                      <td>{cp.location || 'Main Stack'}</td>
                      <td>
                        <StatusBadge status={cp.status || (cp.available ? 'AVAILABLE' : 'BORROWED')} />
                      </td>
                      <td style={{ fontSize: '0.84rem', color: cp.available ? 'var(--status-success-text)' : 'var(--text-muted)' }}>
                        {cp.available ? 'On shelf' : 'Issued'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
