import { prisma } from './src/lib/prisma.js';

async function main() {
  const p = await prisma.project.findFirst();
  console.log("Project:", p);
  process.exit(0);
}
main();
