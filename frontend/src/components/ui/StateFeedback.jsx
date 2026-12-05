import React from 'react';
import { Loader2, AlertCircle, Inbox, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import Modal from './Modal';

export function LoadingState({ message = 'Loading records...' }) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <div className="state-icon">
        <Loader2 size={20} className="spinner" />
      </div>
      <p className="state-desc">{message}</p>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title = 'No records found', description, action = null }) {
  return (
    <div className="state-box">
      <div className="state-icon">
        <Icon size={20} />
      </div>
      <h3 className="state-title">{title}</h3>
      {description && <p className="state-desc">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry = null }) {
  return (
    <div className="state-box" role="alert">
      <div className="state-icon" style={{ color: 'var(--status-danger-text)', background: 'var(--status-danger-bg)' }}>
        <AlertCircle size={20} />
      </div>
      <h3 className="state-title">{title}</h3>
      <p className="state-desc">{message || 'An unexpected error occurred while contacting the server.'}</p>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function AlertBanner({ type = 'info', message, onDismiss = null, action = null }) {
  if (!message) return null;

  const iconMap = {
    success: CheckCircle2,
    error: AlertCircle,
    warning: AlertTriangle,
    info: Info
  };
  const Icon = iconMap[type] || Info;

  return (
    <div className={`alert-banner alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
        <Icon size={16} style={{ flexShrink: 0 }} />
        <span>{message}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss message"
            style={{
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              cursor: 'pointer',
              padding: '2px',
              display: 'inline-flex'
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel
}) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </>
      }
    >
      <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>{message}</p>
    </Modal>
  );
}
