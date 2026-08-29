'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import GscIntegrationCard from '@/components/GscIntegrationCard';
import styles from './styles.module.css';

export default function KeywordManagementPage({ params }) {
  const { id: projectId } = use(params);
  
  const [keywords, setKeywords] = useState([]);
  const [jobs, setJobs] = useState({});
  const [newKeyword, setNewKeyword] = useState('');
  const [region, setRegion] = useState('United States');
  const [language, setLanguage] = useState('en');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchKeywords();
  }, []);

  useEffect(() => {
    // Polling for active analysis jobs
    const interval = setInterval(() => {
      setJobs(currentJobs => {
        const activeKeywordIds = Object.keys(currentJobs).filter(kId => {
          const status = currentJobs[kId]?.status;
          return status && ['pending', 'collecting_data', 'analyzing'].includes(status);
        });

        activeKeywordIds.forEach(async (kId) => {
          try {
            const res = await fetch(`/api/projects/${projectId}/keywords/${kId}/analysis-job`);
            if (res.ok) {
              const updatedJob = await res.json();
              setJobs(prev => ({ ...prev, [kId]: updatedJob }));
            }
          } catch (e) {
            console.error(e);
          }
        });
        
        return currentJobs;
      });
    }, 1500);

    return () => clearInterval(interval);
  }, [projectId]);

  const fetchKeywords = async () => {
    const res = await fetch(`/api/projects/${projectId}/keywords`);
    const data = await res.json();
    if (Array.isArray(data)) {
      setKeywords(data);
      // Pre-fetch jobs for all existing keywords
      data.forEach(async (kw) => {
        const jobRes = await fetch(`/api/projects/${projectId}/keywords/${kw.id}/analysis-job`);
        if (jobRes.ok) {
           const job = await jobRes.json();
           setJobs(prev => ({ ...prev, [kw.id]: job }));
        }
      });
    }
  };

  const handleAddKeyword = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await fetch(`/api/projects/${projectId}/keywords`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: newKeyword, target_region: region, target_language: language })
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        alert(`Error adding keyword: ${errorData.error || 'Unknown error'}`);
      } else {
        setNewKeyword('');
      }
    } catch (error) {
      alert(`Network error: ${error.message}`);
    } finally {
      setLoading(false);
      fetchKeywords();
    }
  };

  const handleAnalyze = async (keywordId) => {
    setLoading(true);
    const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/analysis-job`, { method: 'POST' });
    if (res.ok) {
       const job = await res.json();
       setJobs(prev => ({ ...prev, [keywordId]: job }));
    } else {
       alert("Failed to start analysis");
    }
    setLoading(false);
  };

  const handleDelete = async (keywordId) => {
    if (!confirm('Are you sure you want to delete this keyword?')) return;
    setLoading(true);
    await fetch(`/api/projects/${projectId}/keywords/${keywordId}`, { method: 'DELETE' });
    setLoading(false);
    fetchKeywords();
  };

  return (
    <div className={styles.container}>
      <Link href="/" className={styles.backLink}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back to Dashboard
      </Link>
      
      <div className={styles.header}>
        <h1 className={styles.title}>Keyword Intelligence</h1>
        <p className={styles.subtitle}>Project ID: {projectId}</p>
      </div>

      <GscIntegrationCard projectId={projectId} />
      
      <form onSubmit={handleAddKeyword} className={`${styles.addForm} glass`}>
        <h3 className={styles.formTitle}>Add New Target Keyword</h3>
        <div className={styles.formGroup}>
          <input 
            type="text" 
            className={styles.input}
            value={newKeyword} 
            onChange={e => setNewKeyword(e.target.value)} 
            placeholder="e.g. enterprise AI solutions" 
            required 
          />
          <input 
            type="text" 
            className={styles.inputSmall}
            value={region} 
            onChange={e => setRegion(e.target.value)} 
            placeholder="Region" 
          />
          <input 
            type="text" 
            className={styles.inputSmall}
            value={language} 
            onChange={e => setLanguage(e.target.value)} 
            placeholder="Language" 
          />
          <button type="submit" disabled={loading} className={styles.primaryButton}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Add Keyword
          </button>
        </div>
      </form>

      <div>
        {keywords.map(kw => {
          const job = jobs[kw.id];
          const isAnalyzing = job && ['pending', 'collecting_data', 'analyzing'].includes(job.status);
          
          return (
            <div key={kw.id} className={`${styles.card} glass`}>
              <div className={styles.cardHeader}>
                <h2 className={styles.keywordTitle}>{kw.keyword}</h2>
                <button onClick={() => handleDelete(kw.id)} disabled={loading} className={styles.deleteBtn}>
                  Delete
                </button>
              </div>
              
              <div className={styles.metaTags}>
                <span className={styles.metaBadge}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                  {kw.target_region}
                </span>
                <span className={styles.metaBadge}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path><line x1="4" y1="22" x2="4" y2="15"></line></svg>
                  {kw.target_language}
                </span>
                <span className={styles.metaBadge} style={{ color: kw.status === 'APPROVED' ? '#4ade80' : 'inherit' }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                  {kw.status}
                </span>
              </div>
              
              {kw.metrics && kw.metrics.length > 0 && (
                <div className={styles.metricsBox}>
                  <div className={styles.metricsHeader}>
                    <strong style={{ color: 'var(--text-secondary)' }}>Keyword Search Data</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Source: {kw.metrics[0].provider}
                    </span>
                  </div>
                  <div className={styles.metricsGrid}>
                    <div className={styles.metricItem}>
                      <span className={styles.metricLabel}>Volume</span>
                      <span className={styles.metricValue}>{kw.metrics[0].search_volume ?? 'N/A'}</span>
                    </div>
                    <div className={styles.metricItem}>
                      <span className={styles.metricLabel}>Difficulty (KD)</span>
                      <span className={styles.metricValue}>{kw.metrics[0].keyword_difficulty ?? 'N/A'}</span>
                    </div>
                    <div className={styles.metricItem}>
                      <span className={styles.metricLabel}>Competition</span>
                      <span className={styles.metricValue}>{kw.metrics[0].competition ?? 'N/A'}</span>
                    </div>
                    <div className={styles.metricItem}>
                      <span className={styles.metricLabel}>CPC</span>
                      <span className={styles.metricValue}>${kw.metrics[0].cpc ?? 'N/A'}</span>
                    </div>
                  </div>
                  {kw.metrics[0].data_status === 'unavailable' && (
                    <div className={styles.errorBox} style={{ color: '#fbbf24', borderColor: '#d97706', background: 'rgba(217, 119, 6, 0.1)' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ display: 'inline', marginRight: '0.5rem', verticalAlign: '-3px' }}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                      No search data available for this keyword in this region.
                    </div>
                  )}
                </div>
              )}
              
              {job ? (
                <div className={styles.jobBox}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong style={{ color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.85rem' }}>
                      Status: {job.status.replace(/_/g, ' ')}
                    </strong>
                    <span style={{ fontWeight: 'bold', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>{job.progress}%</span>
                  </div>
                  
                  <div className={styles.progressTrack}>
                    <div className={styles.progressFill} style={{ width: `${job.progress}%`, background: job.status === 'failed' ? 'var(--danger)' : '' }}></div>
                  </div>
                  
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{job.current_step}</p>
                  
                  {job.status === 'failed' && <div className={styles.errorBox}>Error: {job.error_message}</div>}
                  
                  <div style={{ marginTop: '1.5rem' }}>
                    <Link href={`/projects/${projectId}/keywords/${kw.id}`} className={styles.primaryButton} style={{ width: '100%' }}>
                      View Analysis Details &rarr;
                    </Link>
                  </div>
                </div>
              ) : (
                <div style={{ marginTop: '1rem' }}>
                  <button onClick={() => handleAnalyze(kw.id)} disabled={loading || isAnalyzing} className={styles.primaryButton}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                    Run AI Analysis
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
