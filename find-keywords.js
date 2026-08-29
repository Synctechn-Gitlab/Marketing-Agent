async function run() {
  const { prisma } = await import('./src/lib/prisma.js');
  const recommendations = await prisma.contentRecommendation.findMany({
    include: { keyword: true }
  });

  const blogs = recommendations.filter(r => r.selected_content_type === 'blog');
  const services = recommendations.filter(r => r.selected_content_type === 'landing_page');

  console.log("Blogs available:", blogs.length);
  if (blogs.length > 0) {
    console.log("Blog Example:", blogs[0].keyword_id, "->", blogs[0].keyword.keyword);
  }
  
  console.log("Services available:", services.length);
  if (services.length > 0) {
    console.log("Service Example:", services[0].keyword_id, "->", services[0].keyword.keyword);
  }
}

run().catch(console.error).finally(() => prisma.$disconnect());
