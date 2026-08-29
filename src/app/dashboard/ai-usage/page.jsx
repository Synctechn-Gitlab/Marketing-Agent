'use client';

import { useState, useEffect } from 'react';
import styles from './page.module.css';

function formatNumber(num) {
  if (num === null || num === undefined) return '0';
  return new Intl.NumberFormat('en-US').format(num);
}

function formatCost(cost, available) {
  if (!available) return 'Cost unavailable';
  if (cost === null || cost === undefined) return 'Cost unavailable';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cost);
}

function formatDate(dateStr) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).format(new Date(dateStr));
}

function getStatusClass(status) {
  if (status === 'success') return styles.statusSuccess;
  if (status === 'rate_limit' || status === 'quota_exceeded') return styles.statusWarn;
  return styles.statusError;
}

export default function AIUsageDashboard() {
  const [period, setPeriod] = useState('7d');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchUsage = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/ai/usage?period=${period}`);
      if (!res.ok) throw new Error('Failed to fetch AI usage data');
      const json = await res.json();
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsage();
  }, [period]);

  if (loading && !data) {
    return <div className={styles.loadingState}>Loading AI Usage Analytics...</div>;
  }

  if (error) {
    return (
      <div className={styles.container}>
        <div className={`${styles.card} ${styles.glass}`}>
          <h2 className={styles.statusError}>Error Loading Dashboard</h2>
          <p>{error}</p>
          <button className={styles.button} onClick={fetchUsage} style={{ marginTop: '1rem', alignSelf: 'flex-start' }}>Retry</button>
        </div>
      </div>
    );
  }

  if (!data || data.summary.totalRequests === 0) {
    return (
      <div className={styles.container}>
        <div className={styles.header}>
          <h1 className={styles.title}>AI Usage Analytics</h1>
          <div className={styles.controls}>
            <select className={styles.select} value={period} onChange={e => setPeriod(e.target.value)}>
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
            <button className={styles.button} onClick={fetchUsage} disabled={loading}>Refresh</button>
          </div>
        </div>
        <div className={`${styles.emptyState} glass`}>
          No AI usage recorded yet for this period.
        </div>
      </div>
    );
  }

  const { summary, providers, phases, operations, recent } = data;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h1 className={styles.title}>AI Usage Analytics</h1>
        <div className={styles.controls}>
          <select className={styles.select} value={period} onChange={e => setPeriod(e.target.value)}>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
          <button className={styles.button} onClick={fetchUsage} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className={styles.grid}>
        <div className={`${styles.card} glass`}>
          <span className={styles.cardTitle}>Total Requests</span>
          <span className={styles.cardValue}>{formatNumber(summary.totalRequests)}</span>
        </div>
        <div className={`${styles.card} glass`}>
          <span className={styles.cardTitle}>Successful</span>
          <span className={`${styles.cardValue} ${styles.statusSuccess}`}>{formatNumber(summary.successfulRequests)}</span>
        </div>
        <div className={`${styles.card} glass`}>
          <span className={styles.cardTitle}>Failed / Limited</span>
          <span className={`${styles.cardValue} ${styles.statusError}`}>
            {formatNumber(summary.failedRequests + summary.rateLimits + summary.quotaExceeded)}
          </span>
          <span className={styles.cardSub}>Rate Limit: {summary.rateLimits} | Quota: {summary.quotaExceeded}</span>
        </div>
        <div className={`${styles.card} glass`}>
          <span className={styles.cardTitle}>Estimated Cost</span>
          <span className={styles.cardValue}>{formatCost(summary.totalCost, summary.costAvailable)}</span>
        </div>
        <div className={`${styles.card} glass`}>
          <span className={styles.cardTitle}>Input Tokens</span>
          <span className={styles.cardValue}>{formatNumber(summary.totalInputTokens)}</span>
        </div>
        <div className={`${styles.card} glass`}>
          <span className={styles.cardTitle}>Output Tokens</span>
          <span className={styles.cardValue}>{formatNumber(summary.totalOutputTokens)}</span>
        </div>
      </div>

      {data.quotas && (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Today's API Quotas</h2>
          <div className={styles.grid}>
            {Object.entries(data.quotas).map(([provider, q]) => {
              const remaining = Math.max(0, q.limit - q.used);
              const percent = Math.min(100, (q.used / q.limit) * 100);
              const isWarning = percent > 80;
              const isDanger = percent > 95;
              
              return (
                <div key={provider} className={`${styles.card} glass`}>
                  <span className={styles.cardTitle} style={{ textTransform: 'capitalize' }}>{provider} Quota (Requests)</span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '0.5rem' }}>
                    <span className={styles.cardValue}>
                      {formatNumber(q.used)} <span style={{ fontSize: '1rem', color: 'var(--text-secondary)' }}>/ {formatNumber(q.limit)}</span>
                    </span>
                    <span style={{ color: isDanger ? 'var(--danger)' : isWarning ? '#f59e0b' : '#10b981', fontWeight: 600, fontSize: '0.875rem' }}>
                      {formatNumber(remaining)} left
                    </span>
                  </div>
                  <div style={{ height: '6px', background: 'var(--bg-secondary)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ 
                      height: '100%', 
                      width: `${percent}%`, 
                      background: isDanger ? 'var(--danger)' : isWarning ? '#f59e0b' : '#10b981',
                      transition: 'width 0.3s ease'
                    }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>Provider Breakdown</h2>
        <div className={`${styles.tableContainer} glass`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Provider</th>
                <th>Requests (Success / Fail)</th>
                <th>Input Tokens</th>
                <th>Output Tokens</th>
                <th>Total Tokens</th>
                <th>Estimated Cost</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(providers).map(([provider, p]) => (
                <tr key={provider}>
                  <td style={{ textTransform: 'capitalize' }}>{provider}</td>
                  <td>
                    {formatNumber(p.requests)} ({formatNumber(p.successfulRequests)} / {formatNumber(p.failedRequests + p.rateLimits + p.quotaExceeded)})
                  </td>
                  <td>{formatNumber(p.inputTokens)}</td>
                  <td>{formatNumber(p.outputTokens)}</td>
                  <td>{formatNumber(p.totalTokens)}</td>
                  <td>{formatCost(p.estimatedCost, p.estimatedCost !== null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>Phase Breakdown</h2>
        <div className={`${styles.tableContainer} glass`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Phase</th>
                <th>Requests</th>
                <th>Tokens Consumed</th>
                <th>Estimated Cost</th>
              </tr>
            </thead>
            <tbody>
              {phases.sort((a, b) => b.totalTokens - a.totalTokens).map((p) => (
                <tr key={p.phase}>
                  <td>Phase {p.phase}</td>
                  <td>{formatNumber(p.requests)}</td>
                  <td>{formatNumber(p.totalTokens)}</td>
                  <td>{formatCost(p.estimatedCost, p.estimatedCost !== null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>Operation Breakdown</h2>
        <div className={`${styles.tableContainer} glass`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Operation</th>
                <th>Requests</th>
                <th>Tokens Consumed</th>
                <th>Estimated Cost</th>
              </tr>
            </thead>
            <tbody>
              {operations.sort((a, b) => b.totalTokens - a.totalTokens).map((o) => (
                <tr key={o.operation}>
                  <td>{o.operation}</td>
                  <td>{formatNumber(o.requests)}</td>
                  <td>{formatNumber(o.totalTokens)}</td>
                  <td>{formatCost(o.estimatedCost, o.estimatedCost !== null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {recent && recent.length > 0 && (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Recent Usage</h2>
          <div className={`${styles.tableContainer} glass`}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Provider</th>
                  <th>Model</th>
                  <th>Phase / Op</th>
                  <th>Status</th>
                  <th>Tokens (In / Out)</th>
                  <th>Cost</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDate(row.createdAt)}</td>
                    <td style={{ textTransform: 'capitalize' }}>{row.provider}</td>
                    <td>{row.model}</td>
                    <td>{row.phase} / {row.operation || '-'}</td>
                    <td className={getStatusClass(row.status)} style={{ textTransform: 'capitalize' }}>
                      {row.status.replace('_', ' ')}
                    </td>
                    <td>
                      {formatNumber(row.inputTokens)} / {formatNumber(row.outputTokens)}
                    </td>
                    <td>{formatCost(row.estimatedCost, row.costAvailable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}
