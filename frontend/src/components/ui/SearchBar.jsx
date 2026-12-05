import React from 'react';
import { Search, X } from 'lucide-react';

export default function SearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder = 'Search...',
  buttonLabel = 'Search',
  loading = false,
  variant = 'primary',
  rightSlot = null,
  ariaLabel = 'Search'
}) {
  const handleClear = () => {
    onChange('');
    if (onClear) onClear();
  };

  return (
    <form onSubmit={onSubmit} className="search-row" role="search">
      <div className="search-input-wrap">
        <Search size={17} className="search-input-icon" aria-hidden="true" />
        <input
          type="text"
          className="search-input"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {value && (
          <button
            type="button"
            className="search-clear-btn"
            onClick={handleClear}
            aria-label="Clear search"
            title="Clear search"
          >
            <X size={15} />
          </button>
        )}
      </div>
      {rightSlot}
      <button
        type="submit"
        className={`btn ${variant === 'ai' ? 'btn-ai' : 'btn-primary'}`}
        disabled={loading}
      >
        {loading ? 'Searching...' : buttonLabel}
      </button>
    </form>
  );
}
