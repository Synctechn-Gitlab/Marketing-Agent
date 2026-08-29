const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const crawl = await pool.query(`SELECT status, total_pages_crawled FROM "CrawlJob" ORDER BY started_at DESC LIMIT 1`);
    console.log("Crawl Status:", crawl.rows[0]);
  } catch(e) {
    console.error(e);
  } finally {
    pool.end();
  }
}
main();
