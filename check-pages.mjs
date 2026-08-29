import { prisma } from './src/lib/prisma.js';
async function r() {
  const p = await prisma.websiteProfile.findUnique({where:{project_id:'556e09a7-1c47-498b-aaa4-f01a0e3adf0b'}, include: { important_pages: true }});
  console.log(p.important_pages.map(x=>x.url));
}
r().finally(()=>prisma.$disconnect());
