const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  
  try {
    const res = await pool.query('SELECT id, normalized_domain FROM "Project" LIMIT 1');
    if (res.rows.length === 0) {
      console.log("No projects found in database.");
      return;
    }
    
    const project = res.rows[0];
    const start_url = `https://${project.normalized_domain}`;
    
    console.log(`Triggering crawl for Project ID: ${project.id} with URL: ${start_url}`);
    
    const response = await fetch('http://localhost:3000/api/crawl', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_id: project.id,
        start_url: start_url,
        config: { max_pages: 50, max_depth: 3 }
      })
    });
    
    const data = await response.json();
    console.log("Response:", response.status, data);
  } catch(e) {
    console.error("Error:", e);
  } finally {
    await pool.end();
  }
}

main();
