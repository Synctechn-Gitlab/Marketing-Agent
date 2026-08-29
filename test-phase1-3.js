const { POST } = require('./src/app/api/projects/[id]/keywords/[keywordId]/phase1-3/route.js');
const { PrismaClient } = require('./src/generated/client');
const prisma = new PrismaClient();

async function run() {
  const req = {};
  const params = { id: '556e09a7-1c47-498b-aaa4-f01a0e3adf0b', keywordId: '672c9aa8-a41e-41ce-a923-86526ed514c4' };
  
  try {
    const res = await POST(req, { params: Promise.resolve(params) });
    console.log("Status:", res.status);
    console.log(await res.json());
  } catch (e) {
    console.error("Test Error:", e);
  }
}

run().catch(console.error).finally(() => prisma.$disconnect());
