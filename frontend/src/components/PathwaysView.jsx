import React, { useState, useEffect, useCallback } from 'react';
import {
  Route,
  Bookmark,
  CheckCircle2,
  Circle,
  BookOpen,
  FileText,
  Info,
  Play,
  LogIn
} from 'lucide-react';
import StatusBadge from './ui/StatusBadge';
import { LoadingState, EmptyState, AlertBanner } from './ui/StateFeedback';
import {
  getPathways,
  getMyPathways,
  savePathway,
  unsavePathway,
  setPathwayStepCompleted
} from '../api';
import { formatPaperTitle } from '../utils/formatters';

export default function PathwaysView({
  user,
  initialDomainId = null,
  onOpenBookDetail,
  onOpenPaperDetail,
  onOpenAuth
}) {
  const [pathways, setPathways] = useState([]);
  const [myPathways, setMyPathways] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [viewMode, setViewMode] = useState('all'); // 'all' | 'saved'
  const [loading, setLoading] = useState(true);
  const [busyStepId, setBusyStepId] = useState(null);
  const [savingPwId, setSavingPwId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fetchPathwaysData = useCallback(async () => {
    try {
      const allData = await getPathways();
      setPathways(allData || []);
      if (user) {
        const mine = await getMyPathways().catch(() => []);
        setMyPathways(mine || []);
      } else {
        setMyPathways([]);
      }
      if (initialDomainId) {
        const match = (allData || []).find((p) => p.domain_id === Number(initialDomainId));
        if (match) setSelectedId(match.pathway_id);
      } else if (allData?.length > 0) {
        setSelectedId((prev) => prev || allData[0].pathway_id);
      }
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to load learning pathways.');
    } finally {
      setLoading(false);
    }
  }, [user, initialDomainId]);

  useEffect(() => {
    const t = setTimeout(() => { fetchPathwaysData(); }, 0);
    return () => clearTimeout(t);
  }, [fetchPathwaysData]);

  const listToShow = viewMode === 'saved' ? myPathways : pathways;
  const activePathway =
    listToShow.find((p) => p.pathway_id === selectedId) ||
    pathways.find((p) => p.pathway_id === selectedId) ||
    listToShow[0] ||
    null;

  const updatePathwayInLists = (updated) => {
    setPathways((prev) => prev.map((p) => (p.pathway_id === updated.pathway_id ? updated : p)));
    setMyPathways((prev) => {
      if (!updated.is_saved) return prev.filter((p) => p.pathway_id !== updated.pathway_id);
      const exists = prev.some((p) => p.pathway_id === updated.pathway_id);
      return exists ? prev.map((p) => (p.pathway_id === updated.pathway_id ? updated : p)) : [updated, ...prev];
    });
  };

  const handleToggleSave = async (pw) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setSavingPwId(pw.pathway_id);
    setNotice('');
    try {
      if (pw.is_saved) {
        await unsavePathway(pw.pathway_id);
        const updated = { ...pw, is_saved: false };
        updatePathwayInLists(updated);
        setNotice('Pathway removed from saved list.');
      } else {
        await savePathway(pw.pathway_id);
        const updated = { ...pw, is_saved: true };
        updatePathwayInLists(updated);
        setNotice(`Saved "${pw.title}". You can resume it anytime.`);
      }
    } catch (err) {
      setError(err.message || 'Could not update saved pathway.');
    } finally {
      setSavingPwId(null);
    }
  };

  const handleToggleStep = async (pw, step) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setBusyStepId(step.step_id);
    setNotice('');
    try {
      const updated = await setPathwayStepCompleted(pw.pathway_id, step.step_id, !step.completed);
      updatePathwayInLists(updated);
    } catch (err) {
      setError(err.message || 'Could not update step progress.');
    } finally {
      setBusyStepId(null);
    }
  };

  if (loading) {
    return <LoadingState message="Building rule-based learning pathways from domain mappings..." />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <AlertBanner type="error" message={error} onDismiss={() => setError('')} />
      <AlertBanner type="success" message={notice} onDismiss={() => setNotice('')} />

      <div className="alert-banner alert-info">
        <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '0.84rem' }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            <strong>Transparent rule-based pathways:</strong> Steps sequence books, overview/survey papers, foundational earlier work, and recent semantically related research using real domain mappings. Resource difficulty is <em>not</em> claimed as formally verified.
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div className="segmented-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'all'}
            className={`segmented-tab ${viewMode === 'all' ? 'active' : ''}`}
            onClick={() => setViewMode('all')}
          >
            All Domain Pathways ({pathways.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'saved'}
            className={`segmented-tab ${viewMode === 'saved' ? 'active' : ''}`}
            onClick={() => setViewMode('saved')}
          >
            Saved Pathways ({myPathways.length})
          </button>
        </div>
      </div>

      {viewMode === 'saved' && !user ? (
        <EmptyState
          icon={Route}
          title="Sign in to save and track pathways"
          description="Save learning pathways and mark books or papers completed to resume where you left off."
          action={
            <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
              <LogIn size={15} />
              Sign In
            </button>
          }
        />
      ) : listToShow.length === 0 ? (
        <EmptyState
          icon={Route}
          title={viewMode === 'saved' ? 'No saved pathways yet' : 'No pathways available'}
          description={
            viewMode === 'saved'
              ? 'Open any domain pathway and click Save Pathway to track progress here.'
              : 'Map books or papers to domains to generate rule-based learning pathways.'
          }
        />
      ) : (
        <div className="dashboard-split" style={{ alignItems: 'start' }}>
          {/* Pathway selector sidebar */}
          <div className="surface-card surface-card-compact" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', padding: '0 4px' }}>
              Select Pathway
            </div>
            {listToShow.map((pw) => {
              const isSelected = activePathway?.pathway_id === pw.pathway_id;
              return (
                <button
                  key={pw.pathway_id}
                  type="button"
                  className="similar-paper-item"
                  style={{
                    borderColor: isSelected ? 'var(--color-ai)' : undefined,
                    background: isSelected ? 'var(--color-ai-subtle)' : undefined
                  }}
                  onClick={() => setSelectedId(pw.pathway_id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                      {pw.domain_name}
                    </span>
                    <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {pw.completed_steps}/{pw.total_steps}
                    </span>
                  </div>
                  <div style={{ marginTop: '6px', height: '4px', borderRadius: '999px', background: 'var(--bg-surface-muted)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${pw.completion_pct}%`,
                        height: '100%',
                        background: 'var(--color-ai)'
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Pathway detail */}
          {activePathway && (
            <section className="surface-card">
              <div className="section-header" style={{ alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
                    <StatusBadge status="MODE" tone="ai" label="Rule-Based Journey" />
                    <StatusBadge status="STEPS" tone="neutral" label={`${activePathway.total_steps} steps`} />
                    {activePathway.resume_step_order && activePathway.completed_steps > 0 && (
                      <StatusBadge
                        status="RESUME"
                        tone="primary"
                        icon={Play}
                        label={`Resume at Step ${activePathway.resume_step_order}`}
                      />
                    )}
                  </div>
                  <h2 className="section-title" style={{ fontSize: '1.2rem' }}>{activePathway.title}</h2>
                  <p className="section-subtitle" style={{ maxWidth: '640px' }}>{activePathway.description}</p>
                </div>

                <button
                  type="button"
                  className={`btn btn-sm ${activePathway.is_saved ? 'btn-primary' : 'btn-secondary'}`}
                  disabled={savingPwId === activePathway.pathway_id}
                  onClick={() => handleToggleSave(activePathway)}
                >
                  <Bookmark size={14} fill={activePathway.is_saved ? 'currentColor' : 'none'} />
                  {activePathway.is_saved ? 'Saved' : 'Save Pathway'}
                </button>
              </div>

              {user && (
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '5px' }}>
                    <span>Progress</span>
                    <span>{activePathway.completed_steps} of {activePathway.total_steps} completed ({activePathway.completion_pct}%)</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${activePathway.completion_pct}%` }} />
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {activePathway.steps.map((step) => {
                  const displayTitle =
                    step.resource_type === 'PAPER' ? formatPaperTitle(step.title).display : step.title;
                  return (
                    <div
                      key={step.step_id}
                      style={{
                        display: 'flex',
                        gap: '12px',
                        alignItems: 'flex-start',
                        padding: '14px',
                        borderRadius: 'var(--radius-md)',
                        border: `1px solid ${step.completed ? 'var(--status-success-border)' : 'var(--border-subtle)'}`,
                        background: step.completed ? 'var(--status-success-bg)' : 'var(--bg-surface-subtle)'
                      }}
                    >
                      <button
                        type="button"
                        aria-label={step.completed ? `Mark step ${step.step_order} incomplete` : `Mark step ${step.step_order} complete`}
                        disabled={busyStepId === step.step_id}
                        onClick={() => handleToggleStep(activePathway, step)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          padding: '2px',
                          color: step.completed ? 'var(--status-success-text)' : 'var(--text-muted)',
                          flexShrink: 0
                        }}
                      >
                        {step.completed ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                      </button>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' }}>
                          <span className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                            STEP {step.step_order}
                          </span>
                          <StatusBadge status="STAGE" tone="primary" label={step.stage_label} />
                          <StatusBadge status={step.resource_type} />
                          <span className="paper-year">{step.year}</span>
                        </div>
                        <div style={{ fontWeight: 600, fontSize: '0.96rem', color: 'var(--text-primary)', marginBottom: '3px' }}>
                          {displayTitle}
                        </div>
                        {step.rationale && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                            {step.rationale}
                          </div>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            step.resource_type === 'BOOK'
                              ? onOpenBookDetail(step.resource_id)
                              : onOpenPaperDetail(step.resource_id)
                          }
                        >
                          {step.resource_type === 'BOOK' ? <BookOpen size={13} /> : <FileText size={13} />}
                          {step.resource_type === 'BOOK' ? 'Open Book Details' : 'Open Paper Details'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
