const { PrismaClient } = require('./src/generated/client');
const prisma = new PrismaClient(); 
async function main() { 
  const jobs = await prisma.phase1_3Job.findMany({ 
    select: { id: true, keyword_id: true, status: true, error_message: true, updated_at: true } 
  }); 
  console.log(jobs); 
} 
main().finally(() => prisma.$disconnect());
