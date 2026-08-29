const { PrismaClient } = require('./src/generated/client');
const prisma = new PrismaClient();
async function main() {
  const crawlJobs = await prisma.crawlJob.findMany({ include: { _count: { select: { pages: true } } } });
  const profiles = await prisma.websiteProfile.findMany({ include: { important_pages: true } });
  console.log("Crawl Jobs:", JSON.stringify(crawlJobs, null, 2));
  console.log("Profiles:", JSON.stringify(profiles, null, 2));
}
main();
