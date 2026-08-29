import 'dotenv/config';
import { generateText } from './src/lib/seo/ai-client.js';
import { prisma } from './src/lib/prisma.js';

async function run() {
  const giantPrompt = "Please repeat this text verbatim: hello ".repeat(15000); // Big enough to trigger Groq 413

  try {
    console.log('Sending huge prompt to trigger Groq 413 fallback...');
    const result = await generateText(giantPrompt, { phase: '1.2' });
    console.log('Final success result length:', result.length);
    console.log('Final result preview:', result.substring(0, 100));

    // Show recent usage logs
    const logs = await prisma.aIUsage.findMany({
      orderBy: { createdAt: 'desc' },
      take: 2
    });
    console.log('\nAIUsage Logs (Last 2):');
    console.dir(logs, { depth: null });
  } catch (error) {
    console.error('Execution Failed completely:', error);
  } finally {
    await prisma.$disconnect();
  }
}

run();
