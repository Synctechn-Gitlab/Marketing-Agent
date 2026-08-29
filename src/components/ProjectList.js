'use client';
import Link from 'next/link';
import styles from './ProjectList.module.css';

export default function ProjectList({ projects, loading }) {
  if (loading) {
    return <div className={styles.emptyState}>Loading projects...</div>;
  }

  if (!projects || projects.length === 0) {
    return (
      <div className={styles.emptyState}>
        <h3>No projects yet</h3>
        <p>Create your first SEO project to get started.</p>
      </div>
    );
  }

  return (
    <div className={styles.grid}>
      {projects.map((project, index) => (
        <div 
          key={project.id} 
          className={`${styles.card} glass`}
          style={{ animationDelay: `${index * 0.05}s` }}
        >
          <div className={styles.cardHeader}>
            <div>
              <h3 className={styles.projectName}>{project.project_name}</h3>
              <a href={project.website_url} target="_blank" rel="noreferrer" className={styles.domain}>
                {project.normalized_domain}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                  <polyline points="15 3 21 3 21 9"></polyline>
                  <line x1="10" y1="14" x2="21" y2="3"></line>
                </svg>
              </a>
            </div>
            <span className={`${styles.statusBadge} ${project.status === 'pending' ? styles.statusPending : styles.statusActive}`}>
              {project.status}
            </span>
          </div>
          
          <div className={styles.details}>
            <div className={styles.detailItem}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="2" y1="12" x2="22" y2="12"></line>
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
              </svg>
              {project.target_region}
            </div>
            <div className={styles.detailItem}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
                <line x1="4" y1="22" x2="4" y2="15"></line>
              </svg>
              {project.target_language}
            </div>
          </div>
          
          <div style={{ marginTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '1rem' }}>
            <Link href={`/projects/${project.id}/keywords`} style={{ color: '#8892b0', fontSize: '0.85rem', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              Keyword Intelligence
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
