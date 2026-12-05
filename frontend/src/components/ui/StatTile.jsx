import React from 'react';

export default function StatTile({ label, value, subtext, icon: Icon, tone = 'primary', onClick }) {
  const toneClass =
    tone === 'ai'
      ? 'tone-ai'
      : tone === 'gold'
      ? 'tone-gold'
      : tone === 'danger'
      ? 'tone-danger'
      : '';

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`stat-tile ${onClick ? 'stat-tile-clickable' : ''}`}
      style={onClick ? { textAlign: 'left', width: '100%', font: 'inherit' } : undefined}
    >
      <div className="stat-tile-top">
        <span className="stat-label">{label}</span>
        {Icon && (
          <span className={`stat-icon-box ${toneClass}`} aria-hidden="true">
            <Icon size={15} />
          </span>
        )}
      </div>
      <div className="stat-value">{value}</div>
      {subtext && <div className="stat-subtext">{subtext}</div>}
    </Tag>
  );
}
