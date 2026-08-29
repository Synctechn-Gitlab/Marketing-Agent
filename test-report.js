const { GET } = require('./src/app/api/projects/[id]/keywords/[keywordId]/report/route.js');
const { PrismaClient } = require('./src/generated/client');
const prisma = new PrismaClient();

async function run() {
  const keyword = await prisma.keyword.findFirst({
    orderBy: { created_at: 'desc' }
  });
  
  if (!keyword) {
    console.log("No keyword found");
    return;
  }
  
  const req = {};
  const params = { id: keyword.project_id, keywordId: keyword.id };
  
  try {
    const res = await GET(req, { params: Promise.resolve(params) });
    console.log("Status:", res.status);
    console.log("Headers:", res.headers);
  } catch (e) {
    console.error("Test Error:", e);
  }
}

run().catch(console.error).finally(() => prisma.$disconnect());
