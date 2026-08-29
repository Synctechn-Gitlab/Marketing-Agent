require('dotenv').config({ path: '.env' });
const { generateText } = require('./src/lib/seo/ai-client.js');
const { prisma } = require('./src/lib/prisma.js');

async function main() {
  process.env.AI_PROVIDER = 'groq';
  
  console.log("Using provider:", process.env.AI_PROVIDER);
  console.log("Using model:", process.env.GROQ_MODEL);
  console.log("Testing text generation...");

  try {
    const result = await generateText("Return a JSON object with a single field called status whose value is success.", {
      responseMimeType: "application/json",
      phase: "test_phase",
      operation: "test_groq_generation"
    });

    console.log("Generation succeeded!");
    console.log("Result text:", result);
    
    // Verify JSON parse
    let parsed;
    try {
      parsed = JSON.parse(result);
      console.log("Response is valid JSON:", parsed);
    } catch (e) {
      console.log("Response is NOT valid JSON.");
    }

    const latestUsage = await prisma.aIUsage.findFirst({
      orderBy: { createdAt: 'desc' }
    });

    console.log("Latest AIUsage record:");
    if (latestUsage) {
      console.log("- Provider:", latestUsage.provider);
      console.log("- Model:", latestUsage.model);
      console.log("- Status:", latestUsage.status);
      console.log("- Input Tokens:", latestUsage.inputTokens);
      console.log("- Output Tokens:", latestUsage.outputTokens);
      console.log("- Total Tokens:", latestUsage.totalTokens);
    } else {
      console.log("No AIUsage record found.");
    }
    
  } catch (error) {
    console.error("Test failed:", error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
