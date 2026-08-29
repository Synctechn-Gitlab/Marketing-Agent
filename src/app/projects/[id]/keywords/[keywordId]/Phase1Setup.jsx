'use client';

import { useState, useEffect } from 'react';
import styles from '../styles.module.css';

export default function Phase1Setup({ projectId, keywordId, keywordData, recommendation, onApprove }) {
  const [job, setJob] = useState(null);
  const [setupData, setSetupData] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Edit states
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  
  const [editedUrl, setEditedUrl] = useState('');
  const [editedTitle, setEditedTitle] = useState('');
  const [editedDesc, setEditedDesc] = useState('');

  const fetchData = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1?t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        setJob(data);
        if (data.page_setup) {
          setSetupData(data.page_setup);
          if (!editedUrl) setEditedUrl(data.page_setup.approved_url || data.page_setup.recommended_url || '');
          if (!editedTitle) setEditedTitle(data.page_setup.approved_meta_title || data.page_setup.recommended_meta_title || '');
          if (!editedDesc) setEditedDesc(data.page_setup.approved_meta_description || data.page_setup.recommended_meta_description || '');
          if (data.page_setup.approved_by_user && onApprove) {
            onApprove();
          }
        }
      } else if (res.status === 404) {
        // Start job automatically if it doesn't exist
        startJob();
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
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1`, { method: 'POST' });
      if (!res.ok) {
        const errData = await res.json();
        setJob({ status: 'failed', error_message: errData.error || 'Failed to start Phase 1.1 job.' });
        setLoading(false);
        return;
      }
      fetchData();
    } catch (e) {
      console.error(e);
      setJob({ status: 'failed', error_message: 'Network error starting job.' });
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [projectId, keywordId]);

  useEffect(() => {
    if (job && (job.status === 'pending' || job.status === 'generating')) {
      const interval = setInterval(fetchData, 2000);
      return () => clearInterval(interval);
    }
  }, [job?.status]);

  const handleApprove = async () => {
    setLoading(true);
    await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: editedUrl,
        meta_title: editedTitle,
        meta_description: editedDesc
      })
    });
    if (onApprove) onApprove();
    fetchData();
  };

  if (loading && !job) {
    return <div style={{ padding: '2rem' }}>Initializing Phase 1.1...</div>;
  }

  if (job && (job.status === 'pending' || job.status === 'generating')) {
    return (
      <div className={`${styles.card} glass`} style={{ textAlign: 'center', padding: '4rem 2rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '1.5rem', animation: 'pulse 2s infinite' }}>⚙️</div>
        <h2 style={{ margin: '0 0 0.5rem 0', fontWeight: '600' }}>Generating SEO Setup...</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>Analyzing existing pages, keywords, and SERP data...</p>
        <div className={styles.progressTrack} style={{ maxWidth: '400px', margin: '2rem auto 0', height: '8px' }}>
          <div className={styles.progressFill} style={{ width: `${job.progress}%` }}></div>
        </div>
      </div>
    );
  }

  if (job && job.status === 'failed') {
    return (
      <div className={`${styles.card} glass`} style={{ marginTop: '2rem', padding: '2rem', border: '1px solid #ef4444' }}>
        <h3 style={{ margin: '0 0 1rem 0', color: '#ef4444' }}>Phase 1.1 Generation Failed</h3>
        <p style={{ color: 'var(--text-secondary)' }}>{job.error_message || 'An unknown error occurred during generation.'}</p>
        <button onClick={startJob} className={styles.primaryButton} style={{ marginTop: '1rem' }}>
          Retry Generation
        </button>
      </div>
    );
  }

  if (!setupData) return null;

  const isApproved = setupData.approved_by_user;
  const cannibalizationStatus = setupData.cannibalization_status || 'none';

  return (
    <div className={`${styles.card} glass`} style={{ marginTop: '2rem' }}>
      <h3 style={{ margin: '0 0 1.5rem 0', color: 'var(--accent-primary)', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: 'bold' }}>
        PHASE 1.1: SEO Page Setup
      </h3>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '2rem', padding: '1rem', background: 'rgba(0,0,0,0.02)', borderRadius: '8px' }}>
        <div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Approved Keyword</div>
          <div style={{ fontWeight: '600' }}>{keywordData.keyword}</div>
        </div>
        <div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Content Type</div>
          <div style={{ fontWeight: '600' }}>{recommendation.selected_content_type === 'blog' ? 'Blog Post' : 'Landing / Service Page'}</div>
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Approved Topic</div>
          <div style={{ fontWeight: '600' }}>{recommendation.selected_topic}</div>
        </div>
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '2rem 0' }} />

      {/* URL RECOMMENDATION */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h4 style={{ margin: 0, textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px' }}>URL RECOMMENDATION</h4>
          {!isApproved && (
            <button onClick={() => setIsEditingUrl(!isEditingUrl)} className={styles.secondaryButton} style={{ padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}>
              {isEditingUrl ? 'Done' : 'Edit'}
            </button>
          )}
        </div>
        
        {isEditingUrl ? (
          <input 
            type="text" 
            value={editedUrl} 
            onChange={e => setEditedUrl(e.target.value)} 
            style={{ width: '100%', padding: '0.75rem', borderRadius: '4px', border: '1px solid var(--border)' }}
          />
        ) : (
          <div style={{ padding: '1rem', background: '#f8fafc', borderRadius: '4px', border: '1px solid #e2e8f0', fontFamily: 'monospace', fontSize: '1.1rem' }}>
            {editedUrl}
          </div>
        )}

        <div style={{ marginTop: '1rem', fontSize: '0.85rem' }}>
          <strong>Status:</strong> URL Score {setupData.url_score}/100
          {setupData.url_issues && setupData.url_issues.length > 0 && (
            <ul style={{ color: '#ef4444', marginTop: '0.5rem', paddingLeft: '1.5rem' }}>
              {setupData.url_issues.map((issue, idx) => <li key={idx}>{issue}</li>)}
            </ul>
          )}
        </div>
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '2rem 0' }} />

      {/* META TITLE */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h4 style={{ margin: 0, textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px' }}>META TITLE</h4>
          {!isApproved && (
            <button onClick={() => setIsEditingTitle(!isEditingTitle)} className={styles.secondaryButton} style={{ padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}>
              {isEditingTitle ? 'Done' : 'Edit'}
            </button>
          )}
        </div>

        {isEditingTitle ? (
          <input 
            type="text" 
            value={editedTitle} 
            onChange={e => setEditedTitle(e.target.value)} 
            style={{ width: '100%', padding: '0.75rem', borderRadius: '4px', border: '1px solid var(--border)' }}
          />
        ) : (
          <div style={{ fontSize: '1.25rem', color: '#1a0dab', fontWeight: '500' }}>
            {editedTitle}
          </div>
        )}
        <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Character count: {editedTitle.length}
        </div>
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '2rem 0' }} />

      {/* META DESCRIPTION */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h4 style={{ margin: 0, textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px' }}>META DESCRIPTION</h4>
          {!isApproved && (
            <button onClick={() => setIsEditingDesc(!isEditingDesc)} className={styles.secondaryButton} style={{ padding: '0.25rem 0.75rem', fontSize: '0.8rem' }}>
              {isEditingDesc ? 'Done' : 'Edit'}
            </button>
          )}
        </div>

        {isEditingDesc ? (
          <textarea 
            value={editedDesc} 
            onChange={e => setEditedDesc(e.target.value)} 
            rows={3}
            style={{ width: '100%', padding: '0.75rem', borderRadius: '4px', border: '1px solid var(--border)' }}
          />
        ) : (
          <div style={{ fontSize: '1rem', color: '#4d5156', lineHeight: '1.5' }}>
            {editedDesc}
          </div>
        )}
        <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          Character count: {editedDesc.length}
        </div>
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '2rem 0' }} />

      {/* CANNIBALIZATION */}
      <div style={{ marginBottom: '2rem' }}>
        <h4 style={{ margin: '0 0 1rem 0', textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px' }}>CANNIBALIZATION</h4>
        <div>
          <strong>Status: </strong>
          <span style={{ 
            color: cannibalizationStatus === 'none' ? '#22c55e' : (cannibalizationStatus === 'possible' ? '#f59e0b' : '#ef4444'),
            fontWeight: 'bold', textTransform: 'uppercase'
          }}>
            {cannibalizationStatus}
          </span>
        </div>
        {setupData.cannibalization_conflicts && setupData.cannibalization_conflicts.length > 0 && (
          <div style={{ marginTop: '0.5rem' }}>
            <strong>Existing related pages:</strong>
            <ul style={{ margin: '0.5rem 0 0 1.5rem', fontSize: '0.9rem' }}>
              {setupData.cannibalization_conflicts.map((url, idx) => <li key={idx}>{url}</li>)}
            </ul>
          </div>
        )}
      </div>

      <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '2rem 0' }} />

      {/* FINAL RECOMMENDATION */}
      <div>
        <h4 style={{ margin: '0 0 1rem 0', textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px' }}>FINAL RECOMMENDATION</h4>
        <div style={{ fontSize: '1.1rem', fontWeight: 'bold', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ display: 'inline-block', width: '12px', height: '12px', borderRadius: '50%', background: 'var(--accent-primary)' }}></span>
          {setupData.decision === 'CREATE_NEW_PAGE' ? 'Create New Page' : 'Optimize Existing Page'}
        </div>

        {isApproved ? (
          <div style={{ padding: '1rem', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.3)', color: '#16a34a', borderRadius: '4px', textAlign: 'center', fontWeight: 'bold' }}>
            ✓ Setup Approved on {new Date(setupData.approved_at).toLocaleString()}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '1rem' }}>
            <button onClick={handleApprove} className={styles.primaryButton} style={{ flex: 1, padding: '1rem', fontSize: '1.1rem' }}>
              Approve Phase 1.1
            </button>
            <button onClick={startJob} className={styles.secondaryButton} style={{ padding: '1rem' }}>
              Regenerate
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
