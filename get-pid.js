const { PrismaClient } = require('./src/generated/client/index.js');
const prisma = new PrismaClient();
async function r() {
  const b = await prisma.keyword.findUnique({where:{id:'4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded'}});
  console.log('Blog Project:', b.project_id);
  const s = await prisma.keyword.findUnique({where:{id:'55d5f1ea-96dc-477e-ae1b-a56022cab2c8'}});
  console.log('Service Project:', s.project_id);
}
r().finally(()=>prisma.$disconnect());
