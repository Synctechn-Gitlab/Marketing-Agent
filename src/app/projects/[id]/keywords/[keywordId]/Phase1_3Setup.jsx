'use client';

import { useState, useEffect } from 'react';
import styles from '../styles.module.css';

export default function Phase1_3Setup({ projectId, keywordId, keywordData, onApprove }) {
  const [job, setJob] = useState(null);
  const [blueprint, setBlueprint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expandedSections, setExpandedSections] = useState({});

  const fetchData = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-3?t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        setJob(data.job);
        if (data.job?.content_blueprint) {
          setBlueprint(data.job.content_blueprint);
        }
      } else if (res.status === 404) {
        // No job yet, wait for user to start it or auto-start
      } else {
        const errData = await res.json();
        setJob({ status: 'failed', error_message: errData.error || 'Server error occurred while checking job status.' });
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const startJob = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-3`, { method: 'POST' });
      if (!res.ok) {
        const errData = await res.json();
        setJob({ status: 'failed', error_message: errData.error || 'Failed to start Phase 1.3 job.' });
        setLoading(false);
        return;
      }
      fetchData();
    } catch (e) {
      setJob({ status: 'failed', error_message: 'Network error starting job.' });
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [projectId, keywordId]);

  useEffect(() => {
    if (blueprint?.approved_blueprint && onApprove) {
      onApprove();
    }
  }, [blueprint?.approved_blueprint]);

  useEffect(() => {
    if (job && (job.status === 'pending' || job.status === 'generating')) {
      const interval = setInterval(fetchData, 2000);
      return () => clearInterval(interval);
    }
  }, [job?.status]);

  const handleApprove = async () => {
    if (!blueprint) return;
    setLoading(true);
    const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-3/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blueprint_id: blueprint.id, user_changes: {} }) // User changes could be integrated later
    });
    if (res.ok && onApprove) onApprove();
    fetchData();
  };

  const toggleSection = (idx) => {
    setExpandedSections(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  if (loading && !job) return <div style={{ padding: '2rem' }}>Loading Content Blueprint...</div>;

  if (!job || job.status === 'pending') {
    return (
      <div className={`${styles.card} glass`} style={{ marginTop: '2rem', textAlign: 'center', padding: '3rem' }}>
        <h3 style={{ margin: '0 0 1rem 0', color: 'var(--accent-primary)', textTransform: 'uppercase' }}>PHASE 1.3: SEO Content Blueprint</h3>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
          Generate a complete, website-specific structural blueprint using approved phase data.
        </p>
        <button onClick={startJob} className={styles.primaryButton} style={{ padding: '1rem 2rem', fontSize: '1.1rem' }}>
          Generate Content Blueprint
        </button>
      </div>
    );
  }

  if (job.status === 'failed') {
    return (
      <div className={`${styles.card} glass`} style={{ marginTop: '2rem', border: '1px solid #ef4444' }}>
        <h3 style={{ color: '#ef4444' }}>Blueprint Generation Failed</h3>
        <p>{job.error_message || 'An unknown error occurred.'}</p>
        <button onClick={startJob} className={styles.primaryButton}>Retry</button>
      </div>
    );
  }

  if (job.status === 'generating') {
    return (
      <div className={`${styles.card} glass`} style={{ textAlign: 'center', padding: '4rem 2rem', marginTop: '2rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '1.5rem', animation: 'pulse 2s infinite' }}>🏗️</div>
        <h2 style={{ margin: '0 0 0.5rem 0' }}>{job.current_step || 'Drafting Blueprint...'}</h2>
        <div className={styles.progressTrack} style={{ maxWidth: '400px', margin: '2rem auto 0', height: '8px' }}>
          <div className={styles.progressFill} style={{ width: `${job.progress}%` }}></div>
        </div>
      </div>
    );
  }

  if (!blueprint) return null;

  const isApproved = blueprint.approved_blueprint;

  return (
    <div className={`${styles.card} glass`} style={{ marginTop: '2rem' }}>
      <h3 style={{ margin: '0 0 1rem 0', color: 'var(--accent-primary)', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: 'bold' }}>
        PHASE 1.3: CONTENT BLUEPRINT
      </h3>
      
      {/* Search Intent */}
      <div style={{ marginBottom: '2rem', background: '#f8fafc', padding: '1.5rem', borderRadius: '8px' }}>
        <h4 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Search Intent Overview</h4>
        <div style={{ fontSize: '1.2rem', fontWeight: 'bold', marginTop: '0.5rem' }}>
          {blueprint.search_intent?.primary_intent}
        </div>
        <div style={{ color: '#64748b', fontSize: '0.9rem', marginTop: '0.25rem' }}>
          {blueprint.search_intent?.evidence}
        </div>
      </div>

      {/* Content Strategy */}
      <div style={{ marginBottom: '2rem' }}>
        <h4 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
          CONTENT STRATEGY
        </h4>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
          <div><strong>Primary Keyword:</strong> {blueprint.primary_keyword}</div>
          <div><strong>Entities:</strong> {blueprint.entities?.join(', ')}</div>
          <div style={{ gridColumn: '1 / -1' }}><strong>Secondary Keywords:</strong> {blueprint.secondary_keywords?.join(', ')}</div>
        </div>
      </div>

      {/* Content Structure */}
      <div style={{ marginBottom: '2rem' }}>
        <h4 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem', marginBottom: '1rem' }}>
          CONTENT STRUCTURE
        </h4>
        
        {blueprint.h1 && (
          <div style={{ marginBottom: '1rem', padding: '1rem', background: '#eff6ff', borderRadius: '8px', borderLeft: '4px solid #3b82f6' }}>
            <div style={{ fontWeight: 'bold', color: '#1e40af' }}>H1: {blueprint.h1.heading}</div>
            <div style={{ fontSize: '0.85rem', color: '#3b82f6', marginTop: '0.25rem' }}>Reasoning: {blueprint.h1.reason}</div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {blueprint.sections?.map((sec, idx) => {
            const isH3 = sec.type?.toUpperCase() === 'H3';
            const expanded = expandedSections[idx];
            
            return (
              <div key={idx} style={{ marginLeft: isH3 ? '2rem' : '0', background: 'rgba(0,0,0,0.02)', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <div 
                  onClick={() => toggleSection(idx)} 
                  style={{ padding: '1rem', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: isH3 ? '500' : 'bold' }}
                >
                  <div>
                    <span style={{ color: 'var(--text-secondary)', marginRight: '0.5rem', fontSize: '0.8rem' }}>{sec.type}</span>
                    {sec.heading}
                  </div>
                  <span style={{ fontSize: '1.2rem', color: 'var(--text-secondary)' }}>{expanded ? '−' : '+'}</span>
                </div>
                
                {expanded && (
                  <div style={{ padding: '1rem', borderTop: '1px solid var(--border)', background: 'white', fontSize: '0.9rem', color: '#334155' }}>
                    <div style={{ marginBottom: '0.5rem' }}><strong>Purpose:</strong> {sec.purpose}</div>
                    <div style={{ marginBottom: '0.5rem' }}><strong>Target Intent:</strong> {sec.intent}</div>
                    <div style={{ marginBottom: '0.5rem' }}><strong>Keywords:</strong> {sec.keywords?.join(', ')}</div>
                    <div style={{ marginBottom: '0.5rem' }}><strong>Competitor Evidence:</strong> {sec.competitor_evidence?.join(', ')}</div>
                    <div style={{ marginBottom: '0.5rem', color: '#ef4444' }}><strong>Content Gap Addressed:</strong> {sec.content_gap?.join(', ') || 'N/A'}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* FAQs */}
      {blueprint.faqs && blueprint.faqs.length > 0 && (
        <div style={{ marginBottom: '2rem' }}>
          <h4 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
            FAQ STRATEGY
          </h4>
          <ul style={{ paddingLeft: '1.5rem', marginTop: '1rem', fontSize: '0.95rem' }}>
            {blueprint.faqs.map((faq, i) => (
              <li key={i} style={{ marginBottom: '0.5rem' }}>
                <strong>{faq.question}</strong> - <span style={{ color: '#64748b' }}>{faq.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Internal Linking & Trust */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem', marginBottom: '3rem' }}>
        <div>
          <h4 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>INTERNAL LINKING</h4>
          <ul style={{ paddingLeft: '1.2rem', marginTop: '1rem', fontSize: '0.9rem' }}>
            {blueprint.internal_links?.map((link, i) => (
              <li key={i} style={{ marginBottom: '0.5rem' }}>
                <a href={link.target_page} target="_blank" rel="noreferrer" style={{ color: '#2563eb' }}>{link.suggested_anchor_topic}</a>
                <div style={{ color: '#64748b', fontSize: '0.8rem' }}>{link.reason}</div>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 style={{ textTransform: 'uppercase', fontSize: '0.85rem', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>TRUST / E-E-A-T</h4>
          <ul style={{ paddingLeft: '1.2rem', marginTop: '1rem', fontSize: '0.9rem', color: '#0f766e' }}>
            {blueprint.trust_elements?.map((el, i) => <li key={i}>{el}</li>)}
          </ul>
        </div>
      </div>
      
      {/* Differentiation */}
      {blueprint.differentiation_strategy && (
        <div style={{ marginBottom: '3rem', padding: '1.5rem', background: '#fef2f2', borderRadius: '8px', borderLeft: '4px solid #ef4444' }}>
          <h4 style={{ margin: '0 0 1rem 0', color: '#991b1b', textTransform: 'uppercase', fontSize: '0.85rem' }}>How Our Page Should Be Better</h4>
          <ul style={{ margin: 0, paddingLeft: '1.2rem', color: '#7f1d1d' }}>
            {blueprint.differentiation_strategy.map((d, i) => <li key={i} style={{ marginBottom: '0.5rem' }}>{d}</li>)}
          </ul>
        </div>
      )}

      {/* Action Buttons */}
      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '2rem 0' }} />
      {isApproved ? (
        <div style={{ padding: '1rem', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.3)', color: '#16a34a', borderRadius: '4px', textAlign: 'center', fontWeight: 'bold' }}>
          ✓ Content Blueprint Approved on {new Date(blueprint.approved_at).toLocaleString()}
        </div>
      ) : (
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
          <button onClick={handleApprove} className={styles.primaryButton} style={{ padding: '1rem 2rem', fontSize: '1.1rem' }}>
            Approve Blueprint
          </button>
          <button onClick={startJob} className={styles.secondaryButton} style={{ padding: '1rem 2rem' }}>
            Regenerate Blueprint
          </button>
        </div>
      )}
    </div>
  );
}
