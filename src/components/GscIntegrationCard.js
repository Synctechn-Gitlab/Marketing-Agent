'use client';

import { useState, useEffect } from 'react';
import styles from './GscIntegrationCard.module.css';

export default function GscIntegrationCard({ projectId }) {
  const [status, setStatus] = useState('loading');
  const [connection, setConnection] = useState(null);
  const [properties, setProperties] = useState([]);
  const [selectedProperty, setSelectedProperty] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [syncJobs, setSyncJobs] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchStatus();
    fetchSyncJobs();
  }, [projectId]);

  useEffect(() => {
    if (connection && connection.status === 'connected') {
      fetchAnalytics();
    } else if (connection && connection.status === 'connected_pending_selection') {
      fetchProperties();
    }
  }, [connection]);

  // Polling for active sync jobs
  useEffect(() => {
    let interval;
    if (syncing) {
      interval = setInterval(() => {
        fetchSyncJobs();
      }, 3000);
    }
    return () => clearInterval(interval);
  }, [syncing]);

  const fetchStatus = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/gsc/status`);
      const data = await res.json();
      if (data.data) {
        setConnection(data.data);
        setStatus(data.data.status);
      } else {
        setConnection(null);
        setStatus('disconnected');
      }
    } catch (err) {
      console.error(err);
      setStatus('error');
    }
  };

  const fetchProperties = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/gsc/properties`);
      const data = await res.json();
      if (res.ok) {
        setProperties(data.data || []);
      } else {
        setError(data.error || 'Failed to fetch properties');
      }
    } catch (err) {
      console.error(err);
      setError('Failed to fetch properties');
    }
  };

  const fetchAnalytics = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/gsc/analytics?days=90`);
      if (res.ok) {
        const data = await res.json();
        setAnalytics(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchSyncJobs = async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/gsc/sync`);
      const data = await res.json();
      if (res.ok && data.data) {
        setSyncJobs(data.data);
        const hasRunning = data.data.some(job => job.status === 'running' || job.status === 'pending');
        setSyncing(hasRunning);
        if (!hasRunning && syncing) {
          // Sync just finished
          fetchAnalytics();
          fetchStatus();
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectProperty = async () => {
    if (!selectedProperty) return;
    try {
      setError('');
      const res = await fetch(`/api/projects/${projectId}/gsc/select`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteUrl: selectedProperty })
      });
      const data = await res.json();
      if (res.ok) {
        setConnection({ ...connection, status: 'connected', gsc_property_id: selectedProperty });
        setStatus('connected');
        fetchAnalytics();
      } else {
        setError(data.error || 'Failed to select property');
      }
    } catch (err) {
      console.error(err);
      setError('Error selecting property');
    }
  };

  const handleSync = async (type) => {
    try {
      setError('');
      setSyncing(true);
      const res = await fetch(`/api/projects/${projectId}/gsc/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type })
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || 'Failed to start sync');
        setSyncing(false);
      } else {
        fetchSyncJobs();
      }
    } catch (err) {
      console.error(err);
      setError('Error starting sync');
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Are you sure you want to disconnect Google Search Console? Your historical analytics will be preserved.')) return;
    try {
      setError('');
      setSyncing(true);
      const res = await fetch(`/api/projects/${projectId}/gsc/disconnect`, { method: 'POST' });
      if (res.ok) {
        setStatus('disconnected');
        setConnection(null);
        setProperties([]);
        setSelectedProperty('');
      } else {
        const data = await res.json();
        setError(data.error || 'Failed to disconnect');
      }
    } catch (err) {
      console.error(err);
      setError('Error disconnecting');
    } finally {
      setSyncing(false);
    }
  };

  if (status === 'loading') {
    return <div className={`${styles.card} glass`}>Loading Google Search Console data...</div>;
  }

  return (
    <div className={`${styles.card} glass`}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ marginRight: '8px', verticalAlign: 'middle', color: '#4285F4' }}>
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
          </svg>
          Google Search Console
        </h2>
        {status === 'connected' && (
          <span className={styles.statusBadge}>Connected</span>
        )}
      </div>

      {error && <div className={styles.errorBox}>{error} <button onClick={() => setError('')} style={{marginLeft:'10px', background:'none', border:'none', color:'inherit', textDecoration:'underline', cursor:'pointer'}}>Retry</button></div>}

      {status === 'disconnected' && (
        <div className={styles.stateContainer}>
          <p>Connect Google Search Console to unlock real search performance data.</p>
          <a href={`/api/projects/${projectId}/gsc/auth`} className={styles.primaryButton}>
            Connect Google Search Console
          </a>
        </div>
      )}

      {status === 'connected_pending_selection' && (
        <div className={styles.stateContainer}>
          <p>Google Search Console authenticated! Please select the property for this project.</p>
          <div className={styles.formGroup}>
            <select 
              value={selectedProperty} 
              onChange={(e) => setSelectedProperty(e.target.value)}
              className={styles.select}
            >
              <option value="">-- Select a Property --</option>
              {properties.map(p => (
                <option key={p.siteUrl} value={p.siteUrl}>{p.siteUrl}</option>
              ))}
            </select>
            <button onClick={handleSelectProperty} disabled={!selectedProperty} className={styles.primaryButton}>
              Confirm Selection
            </button>
          </div>
        </div>
      )}

      {status === 'connected' && (
        <div>
          <div className={styles.connectedHeader}>
            <div>
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Property: <strong>{connection.gsc_property_id}</strong></p>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Last Sync: {connection.last_sync_at ? new Date(connection.last_sync_at).toLocaleString() : 'Never'}
              </p>
            </div>
            <div className={styles.buttonGroup}>
              <button 
                onClick={handleDisconnect} 
                disabled={syncing} 
                className={styles.secondaryButton}
                style={{ color: 'var(--danger)', borderColor: 'var(--danger)' }}
              >
                Disconnect
              </button>
              <button 
                onClick={() => handleSync('incremental')} 
                disabled={syncing} 
                className={styles.secondaryButton}
              >
                Sync Latest Data
              </button>
              <button 
                onClick={() => handleSync('historical')} 
                disabled={syncing} 
                className={styles.primaryButton}
              >
                Sync Historical Data
              </button>
            </div>
          </div>

          {syncJobs.length > 0 && syncJobs[0].status !== 'completed' && (
             <div className={styles.syncBox}>
               {syncing ? 'Fetching your Search Console data...' : 'Your Search Console data is up to date.'}
               <br />
               <span style={{ fontSize: '0.85rem' }}>
                 Status: {syncJobs[0].status} | Rows Synced: {syncJobs[0].rows_synced}
               </span>
               {syncJobs[0].error_message && <div className={styles.errorBox}>{syncJobs[0].error_message}</div>}
             </div>
          )}
          
          {!syncing && analytics && analytics.normalizedData && analytics.normalizedData.length === 0 && (
            <div className={styles.emptyState}>
              Google Search Console is connected, but no analytics data has been synced yet. Click "Sync Historical Data" to begin.
            </div>
          )}

          {analytics && analytics.siteWideSummary && analytics.siteWideSummary.impressions > 0 && (
            <div className={styles.analyticsSection}>
              <div className={styles.metricsGrid}>
                <div className={styles.metricItem}>
                  <div className={styles.metricLabel}>Total Clicks</div>
                  <div className={styles.metricValue}>{analytics.siteWideSummary.clicks.toLocaleString()}</div>
                </div>
                <div className={styles.metricItem}>
                  <div className={styles.metricLabel}>Total Impressions</div>
                  <div className={styles.metricValue}>{analytics.siteWideSummary.impressions.toLocaleString()}</div>
                </div>
                <div className={styles.metricItem}>
                  <div className={styles.metricLabel}>Average CTR</div>
                  <div className={styles.metricValue}>{(analytics.siteWideSummary.ctr * 100).toFixed(2)}%</div>
                </div>
                <div className={styles.metricItem}>
                  <div className={styles.metricLabel}>Avg Position</div>
                  <div className={styles.metricValue}>{analytics.siteWideSummary.averagePosition.toFixed(1)}</div>
                </div>
              </div>

              {analytics.opportunities && analytics.opportunities.length > 0 && (
                <div className={styles.opportunitiesBox}>
                  <h3 style={{ marginTop: 0, marginBottom: '0.2rem', fontSize: '1rem' }}>SEO Opportunities</h3>
                  <p style={{ margin: 0, marginBottom: '1rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    SEO opportunities are based on query-level Search Console data. Google may exclude anonymous queries from query-level reports for privacy.
                  </p>
                  <div className={styles.opportunityList}>
                    {analytics.opportunities.slice(0, 5).map((opp, idx) => (
                      <div key={idx} className={styles.opportunityItem}>
                        <div className={styles.oppHeader}>
                          <span className={styles.oppType}>{opp.type.replace(/_/g, ' ')}</span>
                          <span className={styles.oppTarget}>{opp.target}</span>
                        </div>
                        <p className={styles.oppReason}>{opp.reason}</p>
                        <div className={styles.oppMetrics}>
                          Impressions: {opp.metrics.impressions.toLocaleString()} | 
                          Position: {opp.metrics.position.toFixed(1)} | 
                          CTR: {(opp.metrics.ctr * 100).toFixed(1)}%
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
