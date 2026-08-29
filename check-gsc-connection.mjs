import pg from 'pg';
import * as dotenv from 'dotenv';
dotenv.config();

const { Client } = pg;

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL
  });

  await client.connect();
  const result = await client.query('SELECT project_id, gsc_property_id, connection_status, encrypted_refresh_token FROM "GoogleSearchConsoleConnection"');
  
  console.log("Connections:");
  result.rows.forEach(r => {
    console.log({
      project_id: r.project_id,
      gsc_property_id: r.gsc_property_id,
      status: r.connection_status,
      has_refresh_token: !!r.encrypted_refresh_token
    });
  });

  await client.end();
}

main().catch(console.error);
