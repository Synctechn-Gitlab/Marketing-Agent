const { PrismaClient } = require('./src/generated/client');
const prisma = new PrismaClient(); 
async function main() { 
  const jobs = await prisma.crawlJob.findMany({ 
    select: { id: true, status: true, _count: { select: { pages: true } } } 
  }); 
  console.log(jobs); 
} 
main().finally(() => prisma.$disconnect());
