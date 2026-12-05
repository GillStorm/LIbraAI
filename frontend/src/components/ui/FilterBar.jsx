import React from 'react';
import { RotateCcw } from 'lucide-react';

export default function FilterBar({ children, onReset, hasActiveFilters = false, resultSummary = null }) {
  return (
    <div className="filter-row">
      {children}
      {hasActiveFilters && onReset && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onReset}
          title="Reset active filters"
        >
          <RotateCcw size={13} />
          Reset filters
        </button>
      )}
      {resultSummary && (
        <span style={{ marginLeft: 'auto', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {resultSummary}
        </span>
      )}
    </div>
  );
}
