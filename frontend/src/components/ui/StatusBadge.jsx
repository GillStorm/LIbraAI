import React from 'react';

const STATUS_MAP = {
  // Availability & Copy status
  AVAILABLE: { cls: 'badge-success', label: 'Available' },
  CHECKED_OUT: { cls: 'badge-warning', label: 'Checked Out' },
  BORROWED: { cls: 'badge-info', label: 'Borrowed' },
  RETURNED: { cls: 'badge-success', label: 'Returned' },
  OVERDUE: { cls: 'badge-danger', label: 'Overdue' },

  // Reservations
  PENDING: { cls: 'badge-info', label: 'Pending Hold' },
  FULFILLED: { cls: 'badge-success', label: 'Fulfilled' },
  CANCELLED: { cls: 'badge-neutral', label: 'Cancelled' },
  EXPIRED: { cls: 'badge-warning', label: 'Expired' },

  // Fines
  UNPAID: { cls: 'badge-danger', label: 'Unpaid' },
  PAID: { cls: 'badge-success', label: 'Paid' },

  // Paper Access Levels
  PUBLIC: { cls: 'badge-success', label: 'Public Access' },
  CAMPUS_ONLY: { cls: 'badge-info', label: 'Campus Only' },
  RESTRICTED: { cls: 'badge-warning', label: 'Restricted' },
  METADATA_ONLY: { cls: 'badge-neutral', label: 'Metadata Only' },

  // Processing Status
  COMPLETED: { cls: 'badge-success', label: 'Indexed' },
  PROCESSING: { cls: 'badge-ai', label: 'Processing' },
  FAILED: { cls: 'badge-danger', label: 'Failed' },

  // User Roles
  STUDENT: { cls: 'badge-primary', label: 'Student' },
  FACULTY: { cls: 'badge-ai', label: 'Faculty' },
  LIBRARIAN: { cls: 'badge-warning', label: 'Librarian' },
  ADMIN: { cls: 'badge-warning', label: 'Admin' },

  // Target Types
  BOOK: { cls: 'badge-primary', label: 'Book' },
  PAPER: { cls: 'badge-ai', label: 'Research Paper' }
};

export default function StatusBadge({ status, label, tone = null, icon: Icon = null }) {
  const key = String(status || '').toUpperCase().replace(/\s+/g, '_');
  const mapped = STATUS_MAP[key];

  const badgeClass = tone ? `badge-${tone}` : mapped ? mapped.cls : 'badge-neutral';
  const displayLabel = label || (mapped ? mapped.label : status || 'Unknown');

  return (
    <span className={`badge ${badgeClass}`}>
      {Icon && <Icon size={12} aria-hidden="true" />}
      {displayLabel}
    </span>
  );
}
