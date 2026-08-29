const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res = await pool.query('SELECT status, total_pages_crawled, error_message FROM "CrawlJob" WHERE id = $1', ['69966480-29b9-4e17-8725-bddbe175f95b']);
    console.log(res.rows[0]);
  } finally {
    pool.end();
  }
}
main();
