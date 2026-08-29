'use client';

import { useState, useEffect } from 'react';
import styles from '../styles.module.css';

export default function Phase1_4Setup({ projectId, keywordId, keywordData }) {
  const [job, setJob] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(null);

  const fetchData = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-4`);
      if (res.ok) {
        const data = await res.json();
        setJob(data.job);
        if (data.job?.content_draft) {
          setDraft(data.job.content_draft);
        }
      } else if (res.status === 404) {
        // No job yet
      } else {
        const errData = await res.json();
        setJob({ status: 'failed', error_message: errData.error });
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
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-4`, { method: 'POST' });
      if (!res.ok) {
        const errData = await res.json();
        setJob({ status: 'failed', error_message: errData.error });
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
    if (job && (job.status === 'pending' || job.status === 'generating')) {
      const interval = setInterval(fetchData, 2000);
      return () => clearInterval(interval);
    }
  }, [job?.status]);

  const handleEditChange = (sectionId, content) => {
    setEdits(prev => ({ ...prev, [sectionId]: content }));
  };

  const saveDraft = async () => {
    setSaving(true);
    await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-4/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draftId: draft.id, userEdits: edits })
    });
    await fetchData();
    setSaving(false);
    setEdits({});
  };

  const regenerateSection = async (sectionId) => {
    setRegenerating(sectionId);
    await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-4/regenerate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sectionId })
    });
    await fetchData();
    setRegenerating(null);
  };

  const handleApprove = async () => {
    setLoading(true);
    const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-4/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draftId: draft.id, userEdits: edits })
    });
    if (!res.ok) {
      const err = await res.json();
      alert(err.error);
      setLoading(false);
      return;
    }
    fetchData();
  };

  const handleDownloadPdf = () => {
    window.open(`/api/projects/${projectId}/keywords/${keywordId}/phase1-4/download`, '_blank');
  };

  if (loading && !job) return <div style={{ padding: '2rem' }}>Loading Content Draft...</div>;

  if (!job || job.status === 'pending') {
    return (
      <div className={`${styles.card} glass`} style={{ marginTop: '2rem', textAlign: 'center', padding: '3rem' }}>
        <h3 style={{ margin: '0 0 1rem 0', color: 'var(--accent-primary)', textTransform: 'uppercase' }}>PHASE 1.4: SEO Content Draft</h3>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
          Generate the actual SEO content section-by-section using the approved Blueprint.
        </p>
        <button onClick={startJob} className={styles.primaryButton} style={{ padding: '1rem 2rem', fontSize: '1.1rem' }}>
          Generate Content
        </button>
      </div>
    );
  }

  if (job.status === 'failed') {
    return (
      <div className={`${styles.card} glass`} style={{ marginTop: '2rem', border: '1px solid #ef4444' }}>
        <h3 style={{ color: '#ef4444' }}>Content Generation Failed</h3>
        <p>{job.error_message || 'An unknown error occurred.'}</p>
        <button onClick={startJob} className={styles.primaryButton}>Retry</button>
      </div>
    );
  }

  if (job.status === 'generating') {
    return (
      <div className={`${styles.card} glass`} style={{ textAlign: 'center', padding: '4rem 2rem', marginTop: '2rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '1.5rem', animation: 'pulse 2s infinite' }}>✍️</div>
        <h2 style={{ margin: '0 0 0.5rem 0' }}>{job.current_section || 'Drafting Content...'}</h2>
        <div className={styles.progressTrack} style={{ maxWidth: '400px', margin: '2rem auto 0', height: '8px' }}>
          <div className={styles.progressFill} style={{ width: `${job.progress}%` }}></div>
        </div>
      </div>
    );
  }

  if (!draft) return null;

  const isApproved = draft.status === 'approved';

  return (
    <div style={{ marginTop: '2rem', display: 'flex', gap: '2rem', alignItems: 'flex-start' }}>
      
      {/* Editor Panel */}
      <div className={`${styles.card} glass`} style={{ flex: '1', padding: '2rem' }}>
        <h3 style={{ margin: '0 0 2rem 0', color: 'var(--accent-primary)', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: 'bold' }}>
          PHASE 1.4: SEO Content Editor
        </h3>
        
        <div style={{ background: '#f8fafc', padding: '1.5rem', borderRadius: '8px', marginBottom: '2rem' }}>
          <div style={{ marginBottom: '0.5rem' }}><strong>Keyword:</strong> {draft.keyword}</div>
          <div style={{ marginBottom: '0.5rem' }}><strong>URL:</strong> {draft.url}</div>
          <div style={{ marginBottom: '0.5rem' }}><strong>Meta Title:</strong> {draft.meta_title}</div>
          <div><strong>Meta Description:</strong> {draft.meta_description}</div>
        </div>

        <h1 style={{ fontSize: '2.5rem', marginBottom: '2rem', borderBottom: '2px solid var(--border)', paddingBottom: '1rem' }}>
          {draft.h1}
        </h1>

        {draft.sections?.map((sec) => (
          <div key={sec.section_id} style={{ marginBottom: '3rem' }}>
            {sec.section_type !== 'intro' && (
              <div style={{ fontSize: sec.section_type === 'H3' ? '1.5rem' : '2rem', fontWeight: 'bold', marginBottom: '1rem', color: '#1e293b' }}>
                {sec.heading}
              </div>
            )}
            
            <div style={{ position: 'relative' }}>
              <textarea 
                value={edits[sec.section_id] !== undefined ? edits[sec.section_id] : sec.content}
                onChange={(e) => handleEditChange(sec.section_id, e.target.value)}
                style={{ 
                  width: '100%', 
                  minHeight: '200px', 
                  padding: '1rem', 
                  borderRadius: '6px', 
                  border: '1px solid #cbd5e1', 
                  fontFamily: 'inherit',
                  fontSize: '1rem',
                  lineHeight: '1.6',
                  resize: 'vertical'
                }}
                disabled={isApproved}
              />
              {!isApproved && (
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', justifyContent: 'flex-end' }}>
                  <button 
                    onClick={() => regenerateSection(sec.section_id)}
                    className={styles.secondaryButton} 
                    style={{ fontSize: '0.8rem', padding: '0.5rem 1rem' }}
                    disabled={regenerating === sec.section_id}
                  >
                    {regenerating === sec.section_id ? 'Regenerating...' : 'Regenerate'}
                  </button>
                </div>
              )}
            </div>
            
            {sec.previous_versions?.length > 0 && (
              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.5rem' }}>
                {sec.previous_versions.length} previous version(s) exist.
              </div>
            )}
          </div>
        ))}
        
        {draft.faqs?.length > 0 && (
          <div style={{ marginBottom: '3rem' }}>
            <h2 style={{ fontSize: '2rem', fontWeight: 'bold', marginBottom: '1.5rem', color: '#1e293b' }}>Frequently Asked Questions</h2>
            {draft.faqs.map(faq => (
              <div key={faq.faq_id} style={{ marginBottom: '2rem' }}>
                <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>{faq.question}</h3>
                <textarea 
                  value={edits[faq.faq_id] !== undefined ? edits[faq.faq_id] : faq.answer}
                  onChange={(e) => handleEditChange(faq.faq_id, e.target.value)}
                  style={{ 
                    width: '100%', 
                    minHeight: '100px', 
                    padding: '1rem', 
                    borderRadius: '6px', 
                    border: '1px solid #cbd5e1', 
                    fontFamily: 'inherit',
                    fontSize: '1rem',
                    lineHeight: '1.6',
                    resize: 'vertical'
                  }}
                  disabled={isApproved}
                />
                {!isApproved && (
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', justifyContent: 'flex-end' }}>
                    <button 
                      onClick={() => regenerateSection(faq.faq_id)}
                      className={styles.secondaryButton} 
                      style={{ fontSize: '0.8rem', padding: '0.5rem 1rem' }}
                      disabled={regenerating === faq.faq_id}
                    >
                      {regenerating === faq.faq_id ? 'Regenerating...' : 'Regenerate'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

      </div>

      {/* Sidebar */}
      <div style={{ width: '320px', flexShrink: 0, position: 'sticky', top: '2rem' }}>
        <div className={`${styles.card} glass`} style={{ padding: '1.5rem', marginBottom: '1rem' }}>
          <h4 style={{ margin: '0 0 1rem 0', color: 'var(--text-secondary)', textTransform: 'uppercase', fontSize: '0.85rem' }}>Content Status</h4>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem', fontSize: '0.9rem' }}>
            <span>Status:</span>
            <span style={{ fontWeight: 'bold', color: isApproved ? '#16a34a' : '#f59e0b' }}>
              {isApproved ? 'APPROVED' : 'DRAFT'}
            </span>
          </div>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem', fontSize: '0.9rem' }}>
            <span>Word Count:</span>
            <span style={{ fontWeight: 'bold' }}>{draft.word_count || 0}</span>
          </div>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem', fontSize: '0.9rem' }}>
            <span>Sections:</span>
            <span style={{ fontWeight: 'bold' }}>{draft.sections?.length || 0}</span>
          </div>
          
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem', fontSize: '0.9rem' }}>
            <span>FAQs:</span>
            <span style={{ fontWeight: 'bold' }}>{draft.faqs?.length || 0}</span>
          </div>
        </div>

        {!isApproved ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <button 
              onClick={saveDraft} 
              className={styles.secondaryButton} 
              style={{ width: '100%', padding: '0.75rem' }}
              disabled={saving || Object.keys(edits).length === 0}
            >
              {saving ? 'Saving...' : 'Save Draft'}
            </button>
            <button 
              onClick={handleApprove} 
              className={styles.primaryButton} 
              style={{ width: '100%', padding: '1rem' }}
            >
              Approve & Run SEO Validation
            </button>
            <button 
              onClick={startJob} 
              className={styles.secondaryButton} 
              style={{ width: '100%', padding: '0.75rem', color: '#ef4444', borderColor: '#fca5a5' }}
            >
              Regenerate All Content
            </button>
          </div>
        ) : (
          <div style={{ padding: '1rem', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.3)', color: '#16a34a', borderRadius: '4px', textAlign: 'center', fontWeight: 'bold' }}>
            ✓ Ready for Phase 1.5 Validation
          </div>
        )}
        
        {/* Always allow download if we have a draft */}
        <button 
          onClick={handleDownloadPdf} 
          className={styles.secondaryButton} 
          style={{ width: '100%', padding: '0.75rem', marginTop: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7 10 12 15 17 10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
          Download Content (PDF)
        </button>
      </div>
      
    </div>
  );
}
