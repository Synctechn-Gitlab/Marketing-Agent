import { PrismaClient } from './src/generated/client/index.js';

const prisma = new PrismaClient();

async function audit() {
  const numProjects = await prisma.project.count();
  const numConnections = await prisma.googleSearchConsoleConnection.count();
  const numJobs = await prisma.gSCSyncJob.count();
  const numRows = await prisma.gSCSearchAnalytics.count();
  
  const connections = await prisma.googleSearchConsoleConnection.findMany({
    select: { project_id: true, connection_status: true, gsc_property_id: true, last_sync_at: true }
  });
  
  const jobs = await prisma.gSCSyncJob.findMany({
    orderBy: { started_at: 'desc' },
    take: 5
  });

  console.log(JSON.stringify({
    numProjects,
    numConnections,
    numJobs,
    numRows,
    connections,
    latestJobs: jobs
  }, null, 2));
}

audit()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
