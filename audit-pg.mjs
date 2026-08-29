import pg from 'pg';
import * as dotenv from 'dotenv';
dotenv.config();

const { Client } = pg;

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL
  });

  await client.connect();

  console.log('--- DB AGGREGATE (2026-07-02 to 2026-08-27) ---');
  
  const result = await client.query(`
    SELECT 
      COUNT(*) as count,
      SUM(clicks) as clicks,
      SUM(impressions) as impressions,
      SUM(position * impressions) as weighted_position_sum,
      MIN(date) as min_date,
      MAX(date) as max_date
    FROM "GSCSearchAnalytics"
    WHERE date >= '2026-07-02T00:00:00Z' AND date <= '2026-08-27T23:59:59Z'
  `);

  const row = result.rows[0];
  const count = parseInt(row.count, 10);
  const clicks = parseInt(row.clicks || 0, 10);
  const impressions = parseInt(row.impressions || 0, 10);
  const weightedPositionSum = parseFloat(row.weighted_position_sum || 0);

  const ctr = impressions > 0 ? (clicks / impressions) : 0;
  const avgPosition = impressions > 0 ? (weightedPositionSum / impressions) : 0;

  console.log(`Row count: ${count}`);
  console.log(`SUM(clicks): ${clicks}`);
  console.log(`SUM(impressions): ${impressions}`);
  console.log(`Weighted CTR: ${(ctr * 100).toFixed(4)}%`);
  console.log(`Weighted Position: ${avgPosition.toFixed(2)}`);
  console.log(`MIN(date): ${row.min_date}`);
  console.log(`MAX(date): ${row.max_date}`);

  await client.end();
}

main().catch(console.error);
