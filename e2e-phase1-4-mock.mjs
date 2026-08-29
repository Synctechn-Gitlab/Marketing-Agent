import { prisma } from './src/lib/prisma.js';
import { processPhase1_4Job } from './src/lib/seo/phase1-4.js';

async function main() {
  const projectId = '556e09a7-1c47-498b-aaa4-f01a0e3adf0b';
  const blogKwId = '4c9fd98f-79ca-4a40-a54a-66d4eb1f3ded';

  // Overwrite global.fetch to mock APIs
  const originalFetch = global.fetch;
  let groqCalls = 0;
  let geminiCalls = 0;
  let openRouterCalls = 0;

  global.fetch = async (url, options) => {
    if (url.includes('api.groq.com')) {
      groqCalls++;
      console.log(`[MOCK] Groq called (attempt ${groqCalls}) -> Returning 429`);
      return {
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        text: async () => JSON.stringify({ error: { message: 'Rate limit exceeded.', code: 'rate_limit_exceeded' } })
      };
    }
    
    if (url.includes('gemini') || url.includes('generativelanguage.googleapis.com')) {
      geminiCalls++;
      console.log(`[MOCK] Gemini called (attempt ${geminiCalls}) -> Returning 429`);
      return {
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        text: async () => JSON.stringify({ error: { message: 'Quota exceeded', code: 'rate_limit_exceeded' } }),
        headers: new Headers()
      };
    }
    
    if (url.includes('openrouter.ai')) {
      openRouterCalls++;
      console.log(`[MOCK] OpenRouter called (attempt ${openRouterCalls}) -> Returning Success`);
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '<p>OpenRouter fallback generated content!</p>' } }],
          usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 }
        })
      };
    }
    
    return originalFetch(url, options);
  };

  console.log("Resetting Phase 1.4 Job for blogKwId...");
  await prisma.phase1_4Job.update({
    where: { keyword_id: blogKwId },
    data: { status: 'pending', progress: 0, current_section: null }
  });
  await prisma.contentDraft.deleteMany({ where: { keyword_id: blogKwId } });

  // Clear 1.4 caches
  await prisma.aICache.deleteMany({ where: { phase: '1.4' } });

  console.log("Triggering Phase 1.4 with mocks active...");
  
  // We'll just run it synchronously
  await processPhase1_4Job(projectId, blogKwId);

  const job = await prisma.phase1_4Job.findUnique({ where: { keyword_id: blogKwId } });
  const draft = await prisma.contentDraft.findUnique({ where: { keyword_id: blogKwId } });

  console.log(`\n=================== E2E RESULT ===================`);
  console.log(`Groq Calls: ${groqCalls} (Expected 3 retries per chunk before fallback)`);
  console.log(`Gemini Calls: ${geminiCalls} (Expected 3 retries per chunk before fallback)`);
  console.log(`OpenRouter Calls: ${openRouterCalls} (Expected successful fallback)`);
  
  if (job) {
    console.log(`Job Status: ${job.status}`);
    console.log(`Job Progress: ${job.progress}%`);
  }
  
  if (draft && draft.sections.length > 0) {
    console.log(`Draft Sections Generated: ${draft.sections.length}`);
    console.log(`Sample Content (Intro): ${draft.sections[0].content}`);
  } else {
    console.log(`Draft failed to generate.`);
  }
  
  global.fetch = originalFetch;
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
