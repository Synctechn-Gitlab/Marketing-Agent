'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from '../styles.module.css';
import Phase1Setup from './Phase1Setup';
import Phase1_2Setup from './Phase1_2Setup';
import Phase1_3Setup from './Phase1_3Setup';
import Phase1_4Setup from './Phase1_4Setup';

export default function KeywordAnalysisPage({ params }) {
  const { id: projectId, keywordId } = use(params);
  const router = useRouter();

  const [keywordData, setKeywordData] = useState(null);
  const [job, setJob] = useState(null);
  const [recommendation, setRecommendation] = useState(null);
  const [contentType, setContentType] = useState('');
  const [loading, setLoading] = useState(true);
  const [phase1Approved, setPhase1Approved] = useState(false);
  const [phase1_2Approved, setPhase1_2Approved] = useState(false);
  const [phase1_3Approved, setPhase1_3Approved] = useState(false);

  const fetchData = async () => {
    try {
      // We can fetch keyword details from the keyword list API or create a specific GET /api/projects/[id]/keywords/[keywordId]
      // For now, let's just fetch all and find it (inefficient but works for Phase 0), or better:
      // Actually we don't have a single GET keyword endpoint. Let's just fetch from the list:
      const kwsRes = await fetch(`/api/projects/${projectId}/keywords`);
      const kws = await kwsRes.json();
      const kw = kws.find(k => k.id === keywordId);
      setKeywordData(kw);

      const jobRes = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/analysis-job`);
      if (jobRes.ok) {
        const jobData = await jobRes.json();
        setJob(jobData);
      }

      const recRes = await fetch(`/api/projects/${projectId}/keywords/${keywordId}/recommendation`);
      if (recRes.ok) {
        const recData = await recRes.json();
        setRecommendation(recData);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [projectId, keywordId]);

  useEffect(() => {
    if (job && ['pending', 'collecting_data', 'analyzing'].includes(job.status)) {
      const interval = setInterval(() => {
        fetchData();
      }, 2000);
      return () => clearInterval(interval);
    }
  }, [job?.status]);

  const handleContentTypeSubmit = async (typeOverride) => {
    const finalType = typeOverride || contentType;
    if (!finalType) return alert("Please select a content type.");
    setLoading(true);
    await fetch(`/api/projects/${projectId}/keywords/${keywordId}/analysis-job/content-type`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content_type: finalType })
    });
    fetchData();
  };

  const handleTopicSelection = async (topicTitle) => {
    setLoading(true);
    await fetch(`/api/projects/${projectId}/keywords/${keywordId}/recommendation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selected_topic: topicTitle })
    });
    await fetchData();
  };

  if (loading && !keywordData) return <div style={{ padding: '2rem' }}>Loading...</div>;
  if (!keywordData) return <div style={{ padding: '2rem' }}>Keyword not found.</div>;

  const metrics = keywordData.metrics && keywordData.metrics.length > 0 ? keywordData.metrics[0] : {};

  return (
    <div className={styles.container}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <Link href={`/projects/${projectId}/keywords`} className={styles.backLink}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
          Back to Keywords
        </Link>
        <a 
          href={`/api/projects/${projectId}/keywords/${keywordId}/report`} 
          download
          className={styles.secondaryButton} 
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none' }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
          Download Report
        </a>
      </div>
      
      <div className={`${styles.card} glass`}>
        <h3 style={{ margin: '0 0 0.5rem 0', color: 'var(--text-secondary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px' }}>KEYWORD</h3>
        <h1 style={{ margin: '0 0 1.5rem 0', fontSize: '2.5rem', fontWeight: '700' }}>{keywordData.keyword}</h1>
        
        <h3 style={{ margin: '0 0 1rem 0', color: 'var(--text-secondary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px' }}>SEARCH DATA</h3>
        <div className={styles.metricsGrid}>
          <div className={styles.metricItem}>
            <span className={styles.metricLabel}>Search Volume</span>
            <span className={styles.metricValue}>{metrics.search_volume ?? 'N/A'}</span>
          </div>
          <div className={styles.metricItem}>
            <span className={styles.metricLabel}>Keyword Difficulty</span>
            <span className={styles.metricValue}>{metrics.keyword_difficulty ?? 'N/A'}</span>
          </div>
          <div className={styles.metricItem}>
            <span className={styles.metricLabel}>Region</span>
            <span className={styles.metricValue}>{keywordData.target_region}</span>
          </div>
        </div>
      </div>

      {/* State 1: Awaiting Content Type */}
      {job?.status === 'awaiting_content_type_approval' && job?.keyword?.content_type_rec && (
        <div className={`${styles.card} glass`} style={{ border: '1px solid var(--border-focus)', boxShadow: '0 0 20px rgba(99, 102, 241, 0.15)' }}>
          <h3 style={{ margin: '0 0 1.5rem 0', color: 'var(--accent-primary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px', fontWeight: 'bold' }}>CONTENT TYPE INTELLIGENCE</h3>
          
          <div style={{ display: 'flex', gap: '2rem', marginBottom: '2rem' }}>
            <div style={{ flex: 1, padding: '1.5rem', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '12px' }}>
              <h4 style={{ margin: '0 0 1rem 0' }}>Data Analysis</h4>
              <ul style={{ margin: 0, paddingLeft: '1.2rem', color: 'var(--text-secondary)', fontSize: '0.95rem', lineHeight: '1.6' }}>
                <li><strong>Search Intent:</strong> {job.keyword.content_type_rec.serp_intent || 'Unknown'}</li>
                <li><strong>Website Alignment:</strong> {job.keyword.content_type_rec.website_alignment}</li>
                <li><strong>SERP Status:</strong> {job.keyword.content_type_rec.serp_status}</li>
                <li><strong>Confidence:</strong> {job.keyword.content_type_rec.confidence}</li>
              </ul>
            </div>
            <div style={{ flex: 1, padding: '1.5rem', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '12px' }}>
              <h4 style={{ margin: '0 0 1rem 0' }}>Fit Scores</h4>
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span>Blog Post</span>
                  <strong>{job.keyword.content_type_rec.blog_score}/100</strong>
                </div>
                <div className={styles.progressTrack} style={{ height: '6px' }}>
                  <div className={styles.progressFill} style={{ width: `${job.keyword.content_type_rec.blog_score}%`, backgroundColor: 'var(--accent-secondary)' }}></div>
                </div>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                  <span>Service / Landing Page</span>
                  <strong>{job.keyword.content_type_rec.service_page_score}/100</strong>
                </div>
                <div className={styles.progressTrack} style={{ height: '6px' }}>
                  <div className={styles.progressFill} style={{ width: `${job.keyword.content_type_rec.service_page_score}%` }}></div>
                </div>
              </div>
            </div>
          </div>

          {job.keyword.content_type_rec.confidence === 'INSUFFICIENT' ? (
            <div style={{ backgroundColor: 'rgba(239, 68, 68, 0.1)', padding: '1rem', borderRadius: '8px', marginBottom: '1rem', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
              <h2 style={{ margin: '0 0 0.5rem 0', fontSize: '1.25rem', color: '#ef4444' }}>Recommendation: Insufficient Data</h2>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>We could not confidently determine the best content type because essential data (such as SERP data or search intent) is unavailable.</p>
            </div>
          ) : (
            <h2 style={{ margin: '0 0 1rem 0', fontSize: '1.5rem', fontWeight: '600' }}>
              Recommended: {job.keyword.content_type_rec.recommended_type === 'blog' ? 'Blog Post' : 'Service / Landing Page'}
            </h2>
          )}
          <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
            {job.keyword.content_type_rec.reason}
          </p>

          <div style={{ display: 'flex', gap: '1rem' }}>
            {job.keyword.content_type_rec.confidence !== 'INSUFFICIENT' && (
              <button 
                onClick={() => handleContentTypeSubmit(job.keyword.content_type_rec.recommended_type)}
                disabled={loading}
                className={styles.primaryButton}
                style={{ flex: 1, padding: '1rem', fontSize: '1.1rem' }}
              >
                Approve Recommendation &rarr;
              </button>
            )}
            <button 
              onClick={() => handleContentTypeSubmit('landing_page')}
              disabled={loading}
              className={job.keyword.content_type_rec.confidence === 'INSUFFICIENT' ? styles.primaryButton : styles.secondaryButton}
              style={{ flex: 1, padding: '1rem', fontSize: '1.1rem' }}
            >
              {job.keyword.content_type_rec.confidence === 'INSUFFICIENT' ? 'Manual: Select Landing Page' : `Override: Use Landing Page`}
            </button>
            <button 
              onClick={() => handleContentTypeSubmit('blog')}
              disabled={loading}
              className={job.keyword.content_type_rec.confidence === 'INSUFFICIENT' ? styles.primaryButton : styles.secondaryButton}
              style={{ flex: 1, padding: '1rem', fontSize: '1.1rem' }}
            >
              {job.keyword.content_type_rec.confidence === 'INSUFFICIENT' ? 'Manual: Select Blog' : `Override: Use Blog`}
            </button>
          </div>
        </div>
      )}

      {/* State 2: Analyzing / Loading */}
      {job && ['pending', 'collecting_data', 'analyzing'].includes(job.status) && (
         <div className={`${styles.card} glass`} style={{ textAlign: 'center', padding: '4rem 2rem' }}>
            <div style={{ fontSize: '3rem', marginBottom: '1.5rem', animation: 'pulse 2s infinite' }}>🧠</div>
            <h2 style={{ margin: '0 0 0.5rem 0', fontWeight: '600' }}>{job.current_step}</h2>
            <p style={{ color: 'var(--text-secondary)', margin: 0 }}>Processing via Google AI models...</p>
            <div className={styles.progressTrack} style={{ maxWidth: '400px', margin: '2rem auto 0', height: '8px' }}>
              <div className={styles.progressFill} style={{ width: `${job.progress}%` }}></div>
            </div>
         </div>
      )}

      {/* State 3: Recommendations Available */}
      {(job?.status === 'awaiting_user_decision' || job?.status === 'completed') && recommendation && recommendation.primary_topic && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', animation: 'fadeIn 0.6s ease-out' }}>
          
          {/* Primary Recommendation */}
          <div className={styles.aiBox}>
             <h3 style={{ margin: '0 0 1rem 0', color: 'var(--accent-primary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
               <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
               AI PRIMARY RECOMMENDATION
             </h3>
             <h2 style={{ margin: '0 0 2rem 0', fontSize: '2rem', lineHeight: '1.3', fontWeight: '700' }}>"{recommendation.primary_topic.title}"</h2>
             
             <div className={styles.recSection}>
                <h4 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', color: 'var(--text-primary)' }}>Why this topic?</h4>
                <ul className={styles.recList}>
                  <li><strong>Intent Match:</strong> {recommendation.primary_topic.search_intent}</li>
                  <li><strong>Business Relevance:</strong> {recommendation.primary_topic.reason}</li>
                  <li><strong>SERP Content Gap:</strong> {recommendation.primary_topic.content_gap}</li>
                  <li><strong>Cannibalization Risk:</strong> {recommendation.primary_topic.cannibalization_risk}</li>
                </ul>
             </div>

             <div style={{ display: 'flex', gap: '3rem', marginBottom: '2.5rem' }}>
               <div>
                 <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.5rem' }}>Website Relevance</div>
                 <div style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>{recommendation.primary_topic.website_relevance}</div>
               </div>
               <div>
                 <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.5rem' }}>Ranking Opportunity</div>
                 <div style={{ fontSize: '1.25rem', fontWeight: 'bold', color: recommendation.primary_topic.opportunity === 'High' ? '#4ade80' : '#fb923c' }}>
                   {recommendation.primary_topic.opportunity}
                 </div>
               </div>
             </div>

             {job?.status === 'awaiting_user_decision' && (
                <button 
                  onClick={() => handleTopicSelection(recommendation.primary_topic.title)}
                  className={styles.primaryButton}
                  style={{ width: '100%', padding: '1rem', fontSize: '1.1rem' }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                  Approve Primary Topic
                </button>
             )}
          </div>

          {/* Alternatives */}
          {recommendation.alternative_topics && recommendation.alternative_topics.length > 0 && (
            <div>
              <h3 style={{ margin: '0 0 1rem 0', color: 'var(--text-secondary)', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px' }}>ALTERNATIVE TOPICS</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {recommendation.alternative_topics.map((alt, i) => (
                   <div key={i} className={styles.altBox}>
                     <div style={{ fontWeight: '500', fontSize: '1.1rem' }}>"{alt.title}"</div>
                     {job?.status === 'awaiting_user_decision' && (
                        <button 
                          onClick={() => handleTopicSelection(alt.title)}
                          className={styles.secondaryButton}
                          style={{ padding: '0.5rem 1.5rem' }}
                        >
                          Select
                        </button>
                     )}
                   </div>
                ))}
              </div>
            </div>
          )}

          {job?.status === 'completed' && (
             <div style={{ padding: '1.5rem', background: 'rgba(34, 197, 94, 0.1)', border: '1px solid rgba(34, 197, 94, 0.3)', color: '#4ade80', borderRadius: 'var(--radius-lg)', textAlign: 'center', fontWeight: 'bold', fontSize: '1.1rem' }}>
               <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ display: 'block', margin: '0 auto 0.5rem' }}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
               Strategy Approved: {recommendation.selected_topic}
             </div>
          )}

        </div>
      )}

      {/* Render Phase 1.1 if Phase 0 is completed */}
      {job?.status === 'completed' && recommendation && recommendation.selected_topic && (
        <Phase1Setup 
          projectId={projectId} 
          keywordId={keywordId} 
          keywordData={keywordData} 
          recommendation={recommendation} 
          onApprove={() => setPhase1Approved(true)}
        />
      )}

      {/* Render Phase 1.2 if Phase 1.1 is approved */}
      {phase1Approved && (
        <Phase1_2Setup 
          projectId={projectId} 
          keywordId={keywordId} 
          keywordData={keywordData}
          onApprove={() => setPhase1_2Approved(true)}
        />
      )}

      {/* Render Phase 1.3 if Phase 1.2 is approved */}
      {phase1_2Approved && (
        <Phase1_3Setup
          projectId={projectId}
          keywordId={keywordId}
          keywordData={keywordData}
          onApprove={() => setPhase1_3Approved(true)}
        />
      )}

      {/* Render Phase 1.4 if Phase 1.3 is approved */}
      {phase1_3Approved && (
        <Phase1_4Setup
          projectId={projectId}
          keywordId={keywordId}
          keywordData={keywordData}
        />
      )}
    </div>
  );
}
