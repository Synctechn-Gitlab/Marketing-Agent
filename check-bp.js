const { Pool } = require('pg');

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const res2 = await pool.query(`
      SELECT b.internal_links 
      FROM "ContentBlueprint" b
      ORDER BY b.updated_at DESC LIMIT 1
    `);
    
    if (res2.rows.length > 0) {
      console.log("Internal Links:", JSON.stringify(res2.rows[0].internal_links, null, 2));
    }
    
    const crawl = await pool.query(`SELECT status, total_pages_crawled FROM "CrawlJob" ORDER BY created_at DESC LIMIT 1`);
    console.log("Crawl Status:", crawl.rows[0]);
    
  } catch(e) {
    console.error(e);
  } finally {
    pool.end();
  }
}
main();
