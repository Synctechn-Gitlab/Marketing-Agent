const { PrismaClient } = require('./src/generated/client');
const prisma = new PrismaClient();

async function main() {
  try {
    const project = await prisma.project.findFirst({
      include: { website_profile: true }
    });
    
    if (!project) {
      console.log("No projects found.");
      process.exit(1);
    }
    
    // Guess start_url from website_profile or project normalized_domain
    let start_url = `https://${project.normalized_domain}`;
    
    console.log(`Triggering crawl for Project ID: ${project.id} with URL: ${start_url}`);
    
    const response = await fetch('http://localhost:3000/api/crawl', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_id: project.id,
        start_url: start_url,
        config: { max_pages: 50, max_depth: 3 }
      })
    });
    
    const data = await response.json();
    console.log("Response:", response.status, data);
  } catch(e) {
    console.error(e);
  } finally {
    // skip disconnect
    process.exit(0);
  }
}

main();
