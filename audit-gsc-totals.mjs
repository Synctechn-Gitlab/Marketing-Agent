import { PrismaClient } from './src/generated/client/index.js';
const prisma = new PrismaClient();

async function main() {
  const startDate = new Date('2026-07-02T00:00:00Z');
  const endDate = new Date('2026-08-27T23:59:59Z');

  // Overall Totals
  const rows = await prisma.gSCSearchAnalytics.findMany({
    where: {
      date: {
        gte: startDate,
        lte: endDate
      }
    }
  });

  let totalClicks = 0;
  let totalImpressions = 0;
  let sumPosition = 0;
  let positionWeight = 0;
  let minDate = new Date('2100-01-01');
  let maxDate = new Date('1970-01-01');

  rows.forEach(row => {
    totalClicks += row.clicks;
    totalImpressions += row.impressions;
    if (row.impressions > 0) {
      sumPosition += (row.position * row.impressions);
      positionWeight += row.impressions;
    }
    if (row.date < minDate) minDate = row.date;
    if (row.date > maxDate) maxDate = row.date;
  });

  const ctr = totalImpressions > 0 ? (totalClicks / totalImpressions) : 0;
  const avgPosition = positionWeight > 0 ? (sumPosition / positionWeight) : 0;

  console.log('--- DB AGGREGATE (2026-07-02 to 2026-08-27) ---');
  console.log(`Row count: ${rows.length}`);
  console.log(`SUM(clicks): ${totalClicks}`);
  console.log(`SUM(impressions): ${totalImpressions}`);
  console.log(`Weighted CTR: ${(ctr * 100).toFixed(4)}%`);
  console.log(`Weighted Position: ${avgPosition.toFixed(2)}`);
  
  if (rows.length > 0) {
    console.log(`MIN(date): ${minDate.toISOString()}`);
    console.log(`MAX(date): ${maxDate.toISOString()}`);
  }
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
