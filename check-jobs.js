const { PrismaClient } = require('./src/generated/client/index.js');
const prisma = new PrismaClient();

async function run() {
  const jobs = await prisma.phase1Job.findMany({
    orderBy: { started_at: 'desc' },
    take: 5
  });
  console.log(JSON.stringify(jobs, null, 2));
}

run()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
