import { PrismaClient } from './src/generated/client/index.js';
const prisma = new PrismaClient();

async function main() {
  const blueprint = await prisma.contentBlueprint.findFirst({
    orderBy: { created_at: 'desc' }
  });
  console.log(JSON.stringify(blueprint, null, 2));
}

main().catch(console.error).finally(() => prisma.$disconnect());
