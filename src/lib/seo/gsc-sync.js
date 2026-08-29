import { getAuthenticatedClient } from './gsc.js';
import { prisma } from '../prisma.js';

const DELAY_BETWEEN_CHUNKS = 1000;
const ROW_LIMIT = 25000;

const delay = (ms) => new Promise(res => setTimeout(res, ms));
const formatYYYYMMDD = (d) => d.toISOString().split('T')[0];

export async function runGscSync(projectId, jobId, startDate, endDate) {
  try {
    console.log(`[GSC Sync] Starting job ${jobId} for project ${projectId}`);
    
    const connection = await prisma.googleSearchConsoleConnection.findUnique({
      where: { project_id: projectId }
    });

    if (!connection || !connection.gsc_property_id || connection.connection_status !== 'connected') {
      throw new Error('Project does not have an active, connected Google Search Console property.');
    }

    const client = await getAuthenticatedClient(projectId);
    
    const startStr = formatYYYYMMDD(startDate);
    const endStr = formatYYYYMMDD(endDate);
    
    console.log(`[GSC Sync] Fetching data for property ${connection.gsc_property_id} from ${startStr} to ${endStr}`);

    let totalRowsSynced = 0;
    let totalRowsFailed = 0;
    let jobHasErrors = false;
    let lastErrorMessage = '';

    // Helper for syncing a specific dimension set
    async function syncDataset(dimensions, targetTable, uniqueConstraintName, isSiteWide) {
      let startRow = 0;
      let hasMore = true;
      let consecutiveErrors = 0;

      while (hasMore) {
        try {
          console.log(`[GSC Sync] Requesting GSC API (${isSiteWide ? 'Site-Wide' : 'Query-Level'}). StartRow: ${startRow}`);
          
          const response = await client.searchanalytics.query({
            siteUrl: connection.gsc_property_id,
            requestBody: {
              startDate: startStr,
              endDate: endStr,
              dimensions: dimensions,
              rowLimit: ROW_LIMIT,
              startRow: startRow
            }
          });

          const rows = response.data.rows || [];
          console.log(`[GSC Sync] Received ${rows.length} rows for ${isSiteWide ? 'Site-Wide' : 'Query-Level'}`);
          
          if (rows.length === 0) {
            hasMore = false;
            break;
          }

          console.log(`[GSC Sync] Upserting to database in batches...`);
          const DB_BATCH_SIZE = 1000;
          
          for (let i = 0; i < rows.length; i += DB_BATCH_SIZE) {
            const chunk = rows.slice(i, i + DB_BATCH_SIZE);
            const operations = chunk.map(row => {
              const rDate = new Date(row.keys[0]);
              
              if (isSiteWide) {
                const page = row.keys[1] || "";
                return prisma.gSCSearchAnalyticsSiteWide.upsert({
                  where: {
                    unique_gsc_site_wide_row: {
                      project_id: projectId,
                      date: rDate,
                      page
                    }
                  },
                  create: {
                    project_id: projectId,
                    date: rDate,
                    page,
                    clicks: row.clicks || 0,
                    impressions: row.impressions || 0,
                    ctr: row.ctr || 0,
                    position: row.position || 0
                  },
                  update: {
                    clicks: row.clicks || 0,
                    impressions: row.impressions || 0,
                    ctr: row.ctr || 0,
                    position: row.position || 0,
                    fetched_at: new Date()
                  }
                });
              } else {
                const query = row.keys[1] || "";
                const page = row.keys[2] || "";
                const country = row.keys[3] || "";
                const device = row.keys[4] || "";
                const search_appearance = ""; 

                return prisma.gSCSearchAnalytics.upsert({
                  where: {
                    unique_gsc_row: {
                      project_id: projectId,
                      date: rDate,
                      query,
                      page,
                      country,
                      device,
                      search_appearance
                    }
                  },
                  create: {
                    project_id: projectId,
                    date: rDate,
                    query,
                    page,
                    country,
                    device,
                    search_appearance,
                    clicks: row.clicks || 0,
                    impressions: row.impressions || 0,
                    ctr: row.ctr || 0,
                    position: row.position || 0
                  },
                  update: {
                    clicks: row.clicks || 0,
                    impressions: row.impressions || 0,
                    ctr: row.ctr || 0,
                    position: row.position || 0,
                    fetched_at: new Date()
                  }
                });
              }
            });

            try {
              await prisma.$transaction(operations, { timeout: 15000 });
              totalRowsSynced += chunk.length;
            } catch (dbError) {
              console.error(`[GSC Sync] DB batch insertion failed. Rows ${startRow + i} to ${startRow + i + chunk.length}`, dbError);
              totalRowsFailed += chunk.length;
              jobHasErrors = true;
              lastErrorMessage = dbError.message || 'Database transaction failed';
            }
          }
          console.log(`[GSC Sync] Database upserts for API chunk completed`);
          startRow += ROW_LIMIT;
          
          if (rows.length < ROW_LIMIT) {
            hasMore = false;
          }

          consecutiveErrors = 0;
          await delay(DELAY_BETWEEN_CHUNKS);

        } catch (chunkError) {
          if (chunkError.code === 429) {
            consecutiveErrors++;
            if (consecutiveErrors > 5) throw new Error('Exceeded maximum rate limit retries');
            const backoff = Math.pow(2, consecutiveErrors) * 1000;
            console.warn(`GSC Rate Limit Hit. Backing off for ${backoff}ms`);
            await delay(backoff);
          } else {
            throw chunkError;
          }
        }
      }
    }

    // 1. Site-Wide Sync
    await syncDataset(['date', 'page'], 'GSCSearchAnalyticsSiteWide', 'unique_gsc_site_wide_row', true);
    
    // 2. Query-Level Sync
    await syncDataset(['date', 'query', 'page', 'country', 'device'], 'GSCSearchAnalytics', 'unique_gsc_row', false);

    const finalStatus = jobHasErrors ? 'failed' : 'completed';
    const finalMessage = jobHasErrors 
      ? `Partial failure. Synced: ${totalRowsSynced}, Failed: ${totalRowsFailed}. Last error: ${lastErrorMessage}`
      : null;

    console.log(`[GSC Sync] Job ${jobId} finished. Status: ${finalStatus}. Synced: ${totalRowsSynced}, Failed: ${totalRowsFailed}`);

    await prisma.gSCSyncJob.update({
      where: { id: jobId },
      data: {
        status: finalStatus,
        completed_at: new Date(),
        rows_synced: totalRowsSynced,
        error_message: finalMessage
      }
    });

    await prisma.googleSearchConsoleConnection.update({
      where: { project_id: projectId },
      data: { last_sync_at: new Date() }
    });

  } catch (error) {
    console.error(`[GSC Sync] Job ${jobId} failed with error:`, error);
    await prisma.gSCSyncJob.update({
      where: { id: jobId },
      data: {
        status: 'failed',
        completed_at: new Date(),
        error_message: error.message || 'Unknown error during sync'
      }
    });
  }
}
