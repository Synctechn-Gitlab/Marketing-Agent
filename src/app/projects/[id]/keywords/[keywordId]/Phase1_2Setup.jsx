'use client';

import { useState, useEffect } from 'react';
import styles from '../styles.module.css';

export default function Phase1_2Setup({ projectId, keywordId, keywordData, onApprove }) {
  const [job, setJob] = useState(null);
  const [serp, setSerp] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');

  const fetchData = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-2?t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        setJob(data.job);
        setSerp(data.serp);
        if (data.job.competitor_analysis) {
          setAnalysis(data.job.competitor_analysis);
        }
      } else if (res.status === 404) {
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
      const res = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-2`, { method: 'POST' });
      if (!res.ok) {
        const errData = await res.json();
        setJob({ status: 'failed', error_message: errData.error || 'Failed to start Phase 1.2 job.' });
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
    if (job && (job.status === 'pending' || job.status === 'crawling' || job.status === 'analyzing')) {
      const interval = setInterval(fetchData, 2000);
      return () => clearInterval(interval);
    }
  }, [job?.status]);

  const isApproved = analysis?.approved_strategy;
  
  useEffect(() => {
    if (isApproved && onApprove) onApprove();
  }, [isApproved, onApprove]);

  const handleApprove = async () => {
    if (!analysis) return;
    setLoading(true);
    await fetch(`/api/projects/${projectId}/keywords/${keywordId}/phase1-2/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ analysis_id: analysis.id })
    });
    fetchData();
    if (onApprove) onApprove();
  };

  if (loading && !job) {
    return <div style={{ padding: '2rem' }}>Initializing Phase 1.2...</div>;
  }

  if (job && job.status === 'failed') {
    return (
      <div className={`${styles.card} glass`} style={{ marginTop: '2rem', padding: '2rem', border: '1px solid #ef4444' }}>
        <h3 style={{ margin: '0 0 1rem 0', color: '#ef4444' }}>Phase 1.2 Generation Failed</h3>
        <p style={{ color: 'var(--text-secondary)' }}>{job.error_message || 'An unknown error occurred during generation.'}</p>
        <button onClick={startJob} className={styles.primaryButton} style={{ marginTop: '1rem' }}>
          Retry Generation
        </button>
      </div>
    );
  }

  if (job && (job.status === 'pending' || job.status === 'crawling' || job.status === 'analyzing')) {
    return (
      <div className={`${styles.card} glass`} style={{ textAlign: 'center', padding: '4rem 2rem', marginTop: '2rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '1.5rem', animation: 'pulse 2s infinite' }}>🔍</div>
        <h2 style={{ margin: '0 0 0.5rem 0', fontWeight: '600' }}>Analyzing Competitors...</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          {job.status === 'crawling' ? 'Crawling top SERP results...' : 'Generating advanced competitor intelligence...'}
        </p>
        <div className={styles.progressTrack} style={{ maxWidth: '400px', margin: '2rem auto 0', height: '8px' }}>
          <div className={styles.progressFill} style={{ width: `${job.progress}%` }}></div>
        </div>
      </div>
    );
  }

  if (!analysis) return null;

  const priorityColor = (p) => {
    if (p?.includes('HIGH')) return '#ef4444';
    if (p?.includes('MEDIUM')) return '#f59e0b';
    return '#10b981';
  };

  return (
    <div className={`${styles.card} glass`} style={{ marginTop: '2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
        <div>
          <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--accent-primary)', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: 'bold' }}>
            PHASE 1.2: Advanced Competitor Intelligence
          </h3>
          <div style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>{keywordData.keyword}</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          <div><strong>Region:</strong> {keywordData.target_region}</div>
          {serp && <div><strong>SERP Retrieved:</strong> {new Date(serp.retrieved_at).toLocaleString()}</div>}
          {serp && <div><strong>Provider:</strong> {serp.provider}</div>}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--border-subtle)', marginBottom: '2rem', overflowX: 'auto' }}>
        <button className={activeTab === 'overview' ? styles.tabActive : styles.tab} onClick={() => setActiveTab('overview')}>SERP Patterns</button>
        <button className={activeTab === 'competitors' ? styles.tabActive : styles.tab} onClick={() => setActiveTab('competitors')}>Deep Analysis (Top 3)</button>
        <button className={activeTab === 'gaps' ? styles.tabActive : styles.tab} onClick={() => setActiveTab('gaps')}>Gaps & Matrix</button>
        <button className={activeTab === 'strategy' ? styles.tabActive : styles.tab} onClick={() => setActiveTab('strategy')}>Final Strategy</button>
      </div>

      {activeTab === 'overview' && (
        <div>
          <h4 style={{ textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px', marginBottom: '1rem' }}>Top 10 SERP Patterns</h4>
          {analysis.top_10_patterns ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
              <div style={{ padding: '1rem', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <strong>Dominant Intents:</strong>
                <ul style={{ paddingLeft: '1.2rem', marginTop: '0.5rem' }}>
                  {analysis.top_10_patterns.search_intents?.map((i, idx) => <li key={idx}>{i}</li>)}
                </ul>
              </div>
              <div style={{ padding: '1rem', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <strong>Page Types:</strong>
                <ul style={{ paddingLeft: '1.2rem', marginTop: '0.5rem' }}>
                  {analysis.top_10_patterns.page_types?.map((i, idx) => <li key={idx}>{i}</li>)}
                </ul>
              </div>
              <div style={{ padding: '1rem', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <strong>Common Entities:</strong>
                <ul style={{ paddingLeft: '1.2rem', marginTop: '0.5rem' }}>
                  {analysis.top_10_patterns.entities?.map((i, idx) => <li key={idx}>{i}</li>)}
                </ul>
              </div>
              <div style={{ padding: '1rem', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <strong>SERP Features:</strong>
                <ul style={{ paddingLeft: '1.2rem', marginTop: '0.5rem' }}>
                  {analysis.top_10_patterns.serp_features?.map((i, idx) => <li key={idx}>{i}</li>)}
                </ul>
              </div>
            </div>
          ) : (
            <p>No pattern data available.</p>
          )}

          {analysis.comparison_table && analysis.comparison_table.rows && (
            <div style={{ overflowX: 'auto' }}>
              <h4 style={{ textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px', marginBottom: '1rem' }}>Our Page vs Top 3 Competitors</h4>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)', borderBottom: '2px solid var(--border-subtle)' }}>
                    <th style={{ padding: '1rem', textAlign: 'left', width: '20%' }}>Metric</th>
                    <th style={{ padding: '1rem', textAlign: 'left', background: 'rgba(59, 130, 246, 0.1)' }}>Our Page</th>
                    {analysis.competitor_pages.map(c => <th key={c.id} style={{ padding: '1rem', textAlign: 'left' }}>Comp #{c.rank}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {analysis.comparison_table.rows.map((row, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '1rem', fontWeight: 'bold' }}>{row.metric}</td>
                      <td style={{ padding: '1rem', background: 'rgba(59, 130, 246, 0.05)', fontWeight: '600' }}>{row.our_page || 'TBD'}</td>
                      <td style={{ padding: '1rem' }}>{row.competitor_1}</td>
                      <td style={{ padding: '1rem' }}>{row.competitor_2}</td>
                      <td style={{ padding: '1rem' }}>{row.competitor_3}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'competitors' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem' }}>
            {analysis.competitor_pages.map((comp) => {
              const score = analysis.score?.find(s => s.rank === comp.rank)?.score;
              return (
                <div key={comp.id} style={{ padding: '1.5rem', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '1px' }}>Position #{comp.rank}</span>
                    {score && <span style={{ fontSize: '1.25rem', fontWeight: 'bold', color: score.total > 70 ? '#10b981' : '#f59e0b' }}>Score: {score.total}/100</span>}
                  </div>
                  <div style={{ fontWeight: '600', fontSize: '1.1rem', marginBottom: '0.5rem' }}>{comp.domain}</div>
                  <a href={comp.url} target="_blank" rel="noreferrer" style={{ fontSize: '0.85rem', color: '#60a5fa', wordBreak: 'break-all', display: 'block', marginBottom: '1.5rem' }}>{comp.url}</a>
                  
                  <div style={{ marginBottom: '1rem' }}>
                    <strong style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>Strengths</strong>
                    <ul style={{ paddingLeft: '1.2rem', margin: '0.5rem 0 0 0', fontSize: '0.9rem' }}>
                      {comp.strengths?.map((s, idx) => <li key={idx}>{s}</li>)}
                    </ul>
                  </div>

                  <div style={{ marginBottom: '1rem' }}>
                    <strong style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>Weaknesses</strong>
                    <ul style={{ paddingLeft: '1.2rem', margin: '0.5rem 0 0 0', fontSize: '0.9rem', color: '#ef4444' }}>
                      {comp.weaknesses?.map((w, idx) => <li key={idx}>{w}</li>)}
                    </ul>
                  </div>

                  {comp.trust_signals && comp.trust_signals.length > 0 && (
                    <div style={{ marginBottom: '1rem' }}>
                      <strong style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>E-E-A-T / Trust Signals</strong>
                      <div style={{ marginTop: '0.5rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                        {comp.trust_signals.map((t, idx) => <span key={idx} style={{ fontSize: '0.8rem', background: 'rgba(34, 197, 94, 0.15)', color: '#4ade80', padding: '0.25rem 0.5rem', borderRadius: '4px' }}>{t}</span>)}
                      </div>
                    </div>
                  )}

                  {comp.freshness && (
                    <div>
                      <strong style={{ fontSize: '0.85rem', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>Freshness</strong>
                      <div style={{ fontSize: '0.9rem', marginTop: '0.25rem', color: comp.freshness.has_outdated_info ? '#ef4444' : '#10b981' }}>
                        {comp.freshness.has_outdated_info ? 'Contains outdated information' : 'Content is fresh'}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'gaps' && (
        <div>
          {analysis.topic_matrix && (
             <div style={{ marginBottom: '3rem', overflowX: 'auto' }}>
               <h4 style={{ textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px', marginBottom: '1rem' }}>Topic Coverage Matrix</h4>
               <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                 <thead>
                   <tr style={{ background: 'var(--bg-secondary)', borderBottom: '2px solid var(--border-subtle)' }}>
                     <th style={{ padding: '1rem', textAlign: 'left' }}>Topic</th>
                     <th style={{ padding: '1rem', textAlign: 'center' }}>Comp #1</th>
                     <th style={{ padding: '1rem', textAlign: 'center' }}>Comp #2</th>
                     <th style={{ padding: '1rem', textAlign: 'center' }}>Comp #3</th>
                     <th style={{ padding: '1rem', textAlign: 'center', background: 'rgba(59, 130, 246, 0.1)' }}>Our Page</th>
                     <th style={{ padding: '1rem', textAlign: 'left' }}>Priority</th>
                   </tr>
                 </thead>
                 <tbody>
                   {analysis.topic_matrix.map((row, idx) => (
                     <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                       <td style={{ padding: '1rem', fontWeight: '500' }}>{row.topic}</td>
                       <td style={{ padding: '1rem', textAlign: 'center' }}>{row.c1}</td>
                       <td style={{ padding: '1rem', textAlign: 'center' }}>{row.c2}</td>
                       <td style={{ padding: '1rem', textAlign: 'center' }}>{row.c3}</td>
                       <td style={{ padding: '1rem', textAlign: 'center', background: 'rgba(59, 130, 246, 0.05)', fontWeight: 'bold' }}>{row.our_page}</td>
                       <td style={{ padding: '1rem', color: priorityColor(row.priority), fontWeight: 'bold' }}>{row.priority}</td>
                     </tr>
                   ))}
                 </tbody>
               </table>
             </div>
          )}

          {analysis.content_gaps && analysis.content_gaps.length > 0 && (
            <div style={{ marginBottom: '3rem' }}>
              <h4 style={{ textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px', marginBottom: '1rem' }}>Content Gaps</h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
                {analysis.content_gaps.map((gap, idx) => (
                  <div key={idx} style={{ padding: '1rem', borderRadius: '8px', borderLeft: `${priorityColor(gap.priority)} 4px solid`, background: 'var(--bg-secondary)' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 'bold', color: priorityColor(gap.priority), marginBottom: '0.5rem' }}>
                      {gap.priority?.replace('_', ' ')}
                    </div>
                    <div style={{ fontWeight: '600', marginBottom: '0.5rem' }}>{gap.gap}</div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}><strong>Evidence:</strong> {gap.evidence}</div>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}><strong>Action:</strong> {gap.action}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analysis.our_website_advantages && analysis.our_website_advantages.length > 0 && (
            <div style={{ marginBottom: '3rem' }}>
              <h4 style={{ textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '1px', marginBottom: '1rem' }}>Our Unique Advantages</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {analysis.our_website_advantages.map((adv, idx) => (
                  <div key={idx} style={{ padding: '1rem', borderRadius: '8px', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
                    <div style={{ fontWeight: 'bold', color: '#4ade80', marginBottom: '0.25rem' }}>{adv.advantage}</div>
                    <div style={{ fontSize: '0.9rem', color: '#4ade80' }}>{adv.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'strategy' && analysis.final_strategy && (
        <div style={{ marginBottom: '3rem', padding: '1.5rem', background: 'var(--bg-secondary)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
          <h4 style={{ margin: '0 0 1.5rem 0', color: 'var(--accent-primary)', fontSize: '1.25rem' }}>Competitive Strategy</h4>
          
          {analysis.final_strategy.recommended_angle && (
            <div style={{ marginBottom: '2rem' }}>
              <strong style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>Recommended Angle</strong>
              <p style={{ margin: '0.5rem 0 0 0', fontSize: '1.05rem', fontWeight: '500' }}>{analysis.final_strategy.recommended_angle}</p>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '2rem' }}>
            <div>
              <h5 style={{ margin: '0 0 0.75rem 0', color: '#4ade80', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.2rem' }}>🎯</span> Must Cover
              </h5>
              <ul style={{ paddingLeft: '1.5rem', margin: 0, fontSize: '0.95rem' }}>
                {analysis.final_strategy.must_cover?.map((i, idx) => <li key={idx} style={{ marginBottom: '0.5rem' }}>{i}</li>)}
              </ul>
            </div>

            <div>
              <h5 style={{ margin: '0 0 0.75rem 0', color: '#facc15', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.2rem' }}>💡</span> Differentiation
              </h5>
              <ul style={{ paddingLeft: '1.5rem', margin: 0, fontSize: '0.95rem' }}>
                {analysis.final_strategy.differentiation?.map((i, idx) => <li key={idx} style={{ marginBottom: '0.5rem' }}>{i}</li>)}
              </ul>
            </div>

            <div>
              <h5 style={{ margin: '0 0 0.75rem 0', color: '#ef4444', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '1.2rem' }}>⚠️</span> Do Not Copy
              </h5>
              <ul style={{ paddingLeft: '1.5rem', margin: 0, fontSize: '0.95rem' }}>
                {analysis.final_strategy.do_not_copy?.map((i, idx) => <li key={idx} style={{ marginBottom: '0.5rem' }}>{i}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* APPROVAL */}
      <hr style={{ border: 'none', borderTop: '1px solid var(--border-subtle)', margin: '2rem 0' }} />
      <div>
        {isApproved ? (
          <div style={{ padding: '1rem', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.3)', color: '#16a34a', borderRadius: '4px', textAlign: 'center', fontWeight: 'bold' }}>
            ✓ Strategy Approved on {new Date(analysis.approved_at).toLocaleString()}
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '1rem', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 'bold', marginBottom: '0.5rem' }}>Would you like to use this competitor strategy for the next phase?</div>
            <div style={{ display: 'flex', gap: '1rem', width: '100%', maxWidth: '600px' }}>
              <button onClick={handleApprove} className={styles.primaryButton} style={{ flex: 1, padding: '1rem', fontSize: '1.1rem' }}>
                Approve Competitor Strategy
              </button>
              <button onClick={startJob} className={styles.secondaryButton} style={{ padding: '1rem' }}>
                Re-run SERP Analysis
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
