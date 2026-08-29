const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  
  try {
    // Select the specific project
    const res = await pool.query('SELECT id, normalized_domain FROM "Project" WHERE normalized_domain = $1 LIMIT 1', ['synctechn.com']);
    if (res.rows.length === 0) {
      console.log("Project 'synctechn.com' not found in database.");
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
