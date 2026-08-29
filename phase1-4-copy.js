import { prisma } from './src/lib/prisma.js';
import { generateText, validateAIProvider } from './src/lib/seo/ai-client.js';
import { checkCacheOrGenerate, buildCacheKey } from './src/lib/seo/ai-cache.js';
import * as cheerio from 'cheerio';

function processHtmlWithCheerio(rawHtml, approvedUrls) {
  const $ = cheerio.load(rawHtml, null, false);
  
  // 1. URL Validation
  $('a').each((i, el) => {
    const href = $(el).attr('href');
    if (!href || !approvedUrls.has(href.toLowerCase())) {
      // Unwrap if unapproved or empty
      $(el).replaceWith($(el).html());
    }
  });

  // 2. Nested Anchors Prevention
  $('a a').each((i, el) => {
    $(el).replaceWith($(el).html());
  });

  // 3. Table Structure Safety
  // Ensure tables are not inside inline elements or headings
  $('h1 table, h2 table, h3 table, p table, strong table').each((i, el) => {
    // move table after the parent
    const $parent = $(el).closest('h1, h2, h3, p, strong');
    $(el).insertAfter($parent);
  });

  return $.html();
}

export async function processPhase1_4Job(projectId, keywordId) {
  try {
    const job = await prisma.phase1_4Job.findUnique({ where: { keyword_id: keywordId } });
    if (!job) return;

    // Load data
    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId },
      include: {
        recommendation: true,
        page_setup: true,
        project: { include: { website_profile: { include: { services: true, topics: true, locations: true, important_pages: true } } } }
      }
    });

    const blueprint = await prisma.contentBlueprint.findUnique({ where: { keyword_id: keywordId } });
    if (!keyword || !blueprint) throw new Error('Missing prerequisite data.');

    const website = keyword.project.website_profile;
    const phase0 = keyword.recommendation;
    const contentType = phase0.selected_content_type;

    // Initialize or fetch Draft
    let draft = await prisma.contentDraft.findUnique({ where: { keyword_id: keywordId } });
    if (!draft) {
      draft = await prisma.contentDraft.create({
        data: {
          keyword_id: keywordId,
          phase1_4_job_id: job.id,
          keyword: keyword.keyword,
          topic: phase0.selected_topic,
          content_type: contentType,
          url: keyword.page_setup?.approved_url || keyword.page_setup?.recommended_url,
          meta_title: keyword.page_setup?.approved_meta_title || keyword.page_setup?.recommended_meta_title,
          meta_description: keyword.page_setup?.approved_meta_description || keyword.page_setup?.recommended_meta_description,
          h1: blueprint.h1?.heading || '',
          sections: [],
          faqs: [],
          status: 'draft',
        }
      });
    }

    // Helper to update Job status
    const updateProgress = async (progress, sectionName) => {
      await prisma.phase1_4Job.update({
        where: { id: job.id },
        data: { progress, current_section: sectionName }
      });
    };

    const pageType = contentType === 'blog' ? 'Blog Post' : 'Service Page';
    
    let sysInstruction = `You are an elite SEO Content Writer.
Rules:
- Generate highly useful, natural, and authoritative content.
- Address search intent directly. Avoid fluff, generic AI filler, and keyword stuffing.
- Use given context and do NOT invent clients, case studies, statistics, or URLs.
- Content Type: ${pageType}`;

    if (contentType === 'blog') {
      sysInstruction += `
- Structure: Informational blog post. Use practical takeaways, examples, and contextual comparison tables where useful (do not invent data).
- CTAs: Insert occasional contextual CTAs between relevant sections linking to relevant services/resources. Do not use generic "Contact Us" CTAs.`;
    } else {
      sysInstruction += `
- Structure: Commercial service page. Informative but conversion-focused. Use tables for service comparisons, capabilities, or ROI where factual data exists.
- CTAs: Strategically place CTAs to guide users toward conversion (e.g. between "Problem" and "Solution", or after "Capabilities"). Use varied, contextually relevant CTA text.`;
    }
    
    sysInstruction += `
- Internal Linking: Use provided internal link recommendations naturally within the content. Do NOT create a separate "Internal Links" list. Do NOT invent URLs.
- Format: Return valid HTML (<p>, <ul>, <strong>, <a>, <table>). CTAs should be formatted semantically, e.g. <p><strong><a href="...">CTA Text</a></strong></p>.`;

    const internalLinks = blueprint.internal_links || [];
    const trustElements = blueprint.trust_elements || [];
    
    const contextStr = `
--- WEBSITE PROFILE ---
Business: ${website?.business_description || 'N/A'}
Services: ${website?.services?.map(s => s.name).join(', ') || 'N/A'}
Trust Elements Approved: ${JSON.stringify(trustElements)}
Search Intent: ${JSON.stringify(blueprint.search_intent)}
Target Keyword: ${keyword.keyword}
INTERNAL LINK RECOMMENDATIONS:
${JSON.stringify(internalLinks)}
`;

    const approvedUrls = new Set();
    internalLinks.forEach(link => {
      if (link.target_page) approvedUrls.add(link.target_page.toLowerCase());
    });
    website?.important_pages?.forEach(page => {
      if (page.url) approvedUrls.add(page.url.toLowerCase());
    });

    let sectionsData = draft.sections || [];
    
    // 1. Intro Section
    let introSection = sectionsData.find(s => s.section_id === 'intro');
    if (!introSection) {
      await updateProgress(10, 'Introduction');
      const prompt = `${contextStr}
Generate the INTRODUCTION for the page (H1: "${blueprint.h1?.heading}").
Instructions:
- Immediately address search intent.
- Explain what the page covers.
- Use the primary keyword naturally.
- DO NOT begin with "In today's digital world..." or similar cliches.
- Include a relevant internal link or CTA if natural.
- Return ONLY the content in HTML format (e.g. <p>...). No markdown wrappers.`;
      const cacheKey = buildCacheKey(['generate_intro', blueprint.id, 'intro', website?.updated_at?.getTime()]);
      const rawHtml = await checkCacheOrGenerate(
        { cacheKey, operation: 'generate_intro', phase: '1.4', ttlDays: null },
        () => generateText(prompt, { systemInstruction: sysInstruction })
      );
      const html = processHtmlWithCheerio(rawHtml.replace(/^```html\s*/, '').replace(/\s*```$/, ''), approvedUrls);
      introSection = {
        section_id: 'intro',
        heading: 'Introduction',
        content: html,
        section_type: 'intro',
        version: 1,
        previous_versions: []
      };
      sectionsData.push(introSection);
      await prisma.contentDraft.update({ where: { id: draft.id }, data: { sections: sectionsData } });
    }

    // 2. Body Sections
    const bpSections = blueprint.sections || [];
    let progressCounter = 10;
    const progressStep = 70 / (bpSections.length || 1);

    for (let i = 0; i < bpSections.length; i++) {
      const secBp = bpSections[i];
      const secId = `sec_${i}`;
      let existing = sectionsData.find(s => s.section_id === secId);
      
      if (!existing) {
        progressCounter += progressStep;
        await updateProgress(Math.floor(progressCounter), `Section: ${secBp.heading}`);
        
        const prompt = `${contextStr}
Generate the content for this specific section:
Heading (${secBp.type}): ${secBp.heading}
Purpose: ${secBp.purpose}
Target Intent: ${secBp.intent}
Keywords to include naturally: ${(secBp.keywords || []).join(', ')}
Entities to include: ${(secBp.entities || []).join(', ')}

Instructions:
- Answer the intended question/purpose directly.
- Maintain logical flow. Use contextual tables if it aids understanding.
- Insert relevant internal links naturally in the text.
- Optionally add a contextual CTA if this section represents a logical conversion point.
- Use HTML formatting (<p>, <ul>, etc.) without the H2/H3 tag itself (we render the heading separately).
- Return ONLY the raw HTML content string. No markdown wrappers like \`\`\`html.`;

        const cacheKey = buildCacheKey(['generate_section', blueprint.id, secId, website?.updated_at?.getTime()]);
        const rawHtml = await checkCacheOrGenerate(
          { cacheKey, operation: 'generate_section', phase: '1.4', ttlDays: null },
          () => generateText(prompt, { systemInstruction: sysInstruction })
        );
        const html = processHtmlWithCheerio(rawHtml.replace(/^```html\s*/, '').replace(/\s*```$/, ''), approvedUrls);
        sectionsData.push({
          section_id: secId,
          heading: secBp.heading,
          content: html,
          section_type: secBp.type,
          version: 1,
          previous_versions: []
        });
        await prisma.contentDraft.update({ where: { id: draft.id }, data: { sections: sectionsData } });
      }
    }

    // 3. FAQs
    let faqsData = draft.faqs || [];
    const bpFaqs = blueprint.faqs || [];
    if (bpFaqs.length > 0 && faqsData.length === 0) {
      await updateProgress(85, 'FAQs');
      
      for (let i = 0; i < bpFaqs.length; i++) {
        const f = bpFaqs[i];
        const prompt = `${contextStr}
Generate a concise, useful answer for this FAQ:
Question: ${f.question}
Intent: ${f.intent}

Instructions:
- Directly answer the question. Use website context if relevant.
- Include a relevant internal link if appropriate.
- Return ONLY the raw HTML string for the answer.`;
        const cacheKey = buildCacheKey(['generate_faq', blueprint.id, `faq_${i}`, website?.updated_at?.getTime()]);
        const rawAns = await checkCacheOrGenerate(
          { cacheKey, operation: 'generate_faq', phase: '1.4', ttlDays: null },
          () => generateText(prompt, { systemInstruction: sysInstruction })
        );
        const ans = processHtmlWithCheerio(rawAns.replace(/^```html\s*/, '').replace(/\s*```$/, ''), approvedUrls);
        faqsData.push({
          faq_id: `faq_${i}`,
          question: f.question,
          answer: ans,
          version: 1,
          previous_versions: []
        });
      }
      await prisma.contentDraft.update({ where: { id: draft.id }, data: { faqs: faqsData } });
    }

    // Calculate word count
    let totalWords = 0;
    sectionsData.forEach(s => {
      const text = s.content.replace(/<[^>]*>?/gm, '');
      totalWords += text.split(/\s+/).length;
    });
    faqsData.forEach(f => {
      const text = f.answer.replace(/<[^>]*>?/gm, '');
      totalWords += text.split(/\s+/).length;
    });

    await prisma.contentDraft.update({
      where: { id: draft.id },
      data: { word_count: totalWords }
    });

    // Mark Complete
    await prisma.phase1_4Job.update({
      where: { id: job.id },
      data: { status: 'awaiting_review', progress: 100, completed_at: new Date(), current_section: 'Done' }
    });

  } catch (error) {
    console.error('Phase 1.4 Generation Error:', error);
    await prisma.phase1_4Job.updateMany({
      where: { keyword_id: keywordId },
      data: { status: 'failed', error_message: error.message }
    });
  }
}

export async function regenerateSection(projectId, keywordId, sectionId, userEdits) {
  const job = await prisma.phase1_4Job.findUnique({ where: { keyword_id: keywordId } });
  if (!job) throw new Error('Job not found');

  const draft = await prisma.contentDraft.findUnique({ where: { keyword_id: keywordId } });
  if (!draft) throw new Error('Draft not found');

  const keyword = await prisma.keyword.findUnique({
    where: { id: keywordId },
    include: {
      recommendation: true,
      project: { include: { website_profile: { include: { services: true, important_pages: true } } } }
    }
  });
  
  const blueprint = await prisma.contentBlueprint.findUnique({ where: { keyword_id: keywordId } });
  if (!keyword || !blueprint) throw new Error('Missing prerequisite data.');

  const website = keyword.project.website_profile;
  const contentType = keyword.recommendation.selected_content_type;
  const pageType = contentType === 'blog' ? 'Blog Post' : 'Service Page';
  
  let sysInstruction = `You are an elite SEO Content Writer.
Rules:
- Generate highly useful, natural, and authoritative content.
- Address search intent directly. Avoid fluff, generic AI filler, and keyword stuffing.
- Use given context and do NOT invent clients, case studies, statistics, or URLs.
- Content Type: ${pageType}`;

  if (contentType === 'blog') {
    sysInstruction += `
- Structure: Informational blog post. Use practical takeaways, examples, and contextual comparison tables where useful (do not invent data).
- CTAs: Insert occasional contextual CTAs between relevant sections linking to relevant services/resources. Do not use generic "Contact Us" CTAs.`;
  } else {
    sysInstruction += `
- Structure: Commercial service page. Informative but conversion-focused. Use tables for service comparisons, capabilities, or ROI where factual data exists.
- CTAs: Strategically place CTAs to guide users toward conversion (e.g. between "Problem" and "Solution", or after "Capabilities"). Use varied, contextually relevant CTA text.`;
  }
  
  sysInstruction += `
- Internal Linking: Use provided internal link recommendations naturally within the content. Do NOT create a separate "Internal Links" list. Do NOT invent URLs.
- Format: Return valid HTML (<p>, <ul>, <strong>, <a>, <table>). CTAs should be formatted semantically, e.g. <p><strong><a href="...">CTA Text</a></strong></p>.`;

  const internalLinks = blueprint.internal_links || [];
  const trustElements = blueprint.trust_elements || [];
  
  const contextStr = `
--- WEBSITE PROFILE ---
Business: ${website?.business_description || 'N/A'}
Services: ${website?.services?.map(s => s.name).join(', ') || 'N/A'}
Trust Elements Approved: ${JSON.stringify(trustElements)}
Search Intent: ${JSON.stringify(blueprint.search_intent)}
Target Keyword: ${keyword.keyword}
INTERNAL LINK RECOMMENDATIONS:
${JSON.stringify(internalLinks)}
`;

  const approvedUrls = new Set();
  internalLinks.forEach(link => {
    if (link.target_page) approvedUrls.add(link.target_page.toLowerCase());
  });
  website?.important_pages?.forEach(page => {
    if (page.url) approvedUrls.add(page.url.toLowerCase());
  });

  let sectionsData = draft.sections || [];
  let faqsData = draft.faqs || [];

  if (sectionId === 'intro') {
    const prompt = `${contextStr}
Generate the INTRODUCTION for the page (H1: "${blueprint.h1?.heading}").
Instructions:
- Immediately address search intent.
- Explain what the page covers.
- Use the primary keyword naturally.
- DO NOT begin with "In today's digital world..." or similar cliches.
- Include a relevant internal link or CTA if natural.
- Return ONLY the content in HTML format (e.g. <p>...). No markdown wrappers.`;
    const rawHtml = await generateText(prompt, { systemInstruction: sysInstruction, phase: '1.4' });
    const html = processHtmlWithCheerio(rawHtml.replace(/^```html\s*/, '').replace(/\s*```$/, ''), approvedUrls);
    const sIndex = sectionsData.findIndex(s => s.section_id === 'intro');
    if (sIndex > -1) {
      const old = sectionsData[sIndex];
      old.previous_versions.push({ content: old.content, version: old.version });
      old.content = html;
      old.version += 1;
    }
    await prisma.contentDraft.update({ where: { id: draft.id }, data: { sections: sectionsData } });

  } else if (sectionId.startsWith('sec_')) {
    const idx = parseInt(sectionId.split('_')[1]);
    const secBp = blueprint.sections[idx];
    if (secBp) {
      const prompt = `${contextStr}
Generate the content for this specific section:
Heading (${secBp.type}): ${secBp.heading}
Purpose: ${secBp.purpose}
Target Intent: ${secBp.intent}
Keywords to include naturally: ${(secBp.keywords || []).join(', ')}
Entities to include: ${(secBp.entities || []).join(', ')}

User specific instructions for regeneration: ${userEdits || 'None'}

Instructions:
- Answer the intended question/purpose directly.
- Maintain logical flow. Use contextual tables if it aids understanding.
- Insert relevant internal links naturally in the text.
- Optionally add a contextual CTA if this section represents a logical conversion point.
- Use HTML formatting without the heading tag itself.
- Return ONLY the raw HTML content string. No markdown wrappers.`;
      
      const rawHtml = await generateText(prompt, { systemInstruction: sysInstruction, phase: '1.4' });
      const html = processHtmlWithCheerio(rawHtml.replace(/^```html\s*/, '').replace(/\s*```$/, ''), approvedUrls);
      const sIndex = sectionsData.findIndex(s => s.section_id === sectionId);
      if (sIndex > -1) {
        const old = sectionsData[sIndex];
        old.previous_versions.push({ content: old.content, version: old.version });
        old.content = html;
        old.version += 1;
      }
      await prisma.contentDraft.update({ where: { id: draft.id }, data: { sections: sectionsData } });
    }
  } else if (sectionId.startsWith('faq_')) {
    const idx = parseInt(sectionId.split('_')[1]);
    const f = blueprint.faqs[idx];
    if (f) {
      const prompt = `${contextStr}
Generate a concise, useful answer for this FAQ:
Question: ${f.question}
Intent: ${f.intent}

User specific instructions for regeneration: ${userEdits || 'None'}

Instructions:
- Directly answer the question. Use website context if relevant.
- Include a relevant internal link if appropriate.
- Return ONLY the raw HTML string for the answer.`;
      const rawAns = await generateText(prompt, { systemInstruction: sysInstruction, phase: '1.4' });
      const ans = processHtmlWithCheerio(rawAns.replace(/^```html\s*/, '').replace(/\s*```$/, ''), approvedUrls);
      const fIndex = faqsData.findIndex(x => x.faq_id === sectionId);
      if (fIndex > -1) {
        const old = faqsData[fIndex];
        old.previous_versions.push({ answer: old.answer, version: old.version });
        old.answer = ans;
        old.version += 1;
      }
      await prisma.contentDraft.update({ where: { id: draft.id }, data: { faqs: faqsData } });
    }
  }

  // Recalculate word count
  let totalWords = 0;
  sectionsData.forEach(s => {
    const text = s.content.replace(/<[^>]*>?/gm, '');
    totalWords += text.split(/\s+/).length;
  });
  faqsData.forEach(f => {
    const text = f.answer.replace(/<[^>]*>?/gm, '');
    totalWords += text.split(/\s+/).length;
  });

  await prisma.contentDraft.update({
    where: { id: draft.id },
    data: { word_count: totalWords }
  });
}
