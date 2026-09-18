import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;

    const phase1_4 = await prisma.phase1_4Job.findUnique({
      where: { keyword_id: keywordId },
      include: { content_draft: true }
    });

    const phase1_3 = await prisma.phase1_3Job.findUnique({
      where: { keyword_id: keywordId },
      include: { content_blueprint: true }
    });

    if (!phase1_4 || !phase1_4.content_draft) {
      return NextResponse.json({ error: 'Content draft not found' }, { status: 404 });
    }

    const draft = phase1_4.content_draft;
    const blueprint = phase1_3?.content_blueprint || null;

    const PDFDocument = require('pdfkit-table');
    
    const pdfBuffer = await new Promise(async (resolve) => {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const buffers = [];
      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        resolve(Buffer.concat(buffers));
      });

      const primaryColor = '#2563eb';
      const textColor = '#1e293b';
      const lightText = '#64748b';

      // Header
      doc.rect(0, 0, doc.page.width, 100).fill(primaryColor);
      doc.fillColor('white').fontSize(24).font('Helvetica-Bold').text('SEO Content Strategy & Draft', 50, 35);
      doc.fontSize(14).font('Helvetica').text(`Keyword: ${draft.keyword}`, 50, 70);
      
      doc.y = 120;
      doc.fillColor(lightText).fontSize(10).text(`Generated on: ${new Date().toLocaleDateString()}`, { align: 'right' });
      doc.moveDown(1);

      // Blueprint Section
      if (blueprint) {
        doc.fillColor(primaryColor).fontSize(14).font('Helvetica-Bold').text('Phase 1.3: Content Blueprint');
        doc.moveTo(50, doc.y + 5).lineTo(doc.page.width - 50, doc.y + 5).strokeColor('#cbd5e1').stroke();
        doc.moveDown(1);

        doc.fillColor(textColor);
        
        // Search Intent
        const intent = typeof blueprint.search_intent === 'string' ? JSON.parse(blueprint.search_intent) : blueprint.search_intent;
        if (intent && intent.primary_intent) {
          doc.fontSize(11).font('Helvetica-Bold').text('Search Intent: ', { continued: true }).font('Helvetica').text(`${intent.primary_intent} (${intent.secondary_intent || ''})`);
          doc.moveDown(0.5);
        }

        // Keywords & Entities
        const secKeywords = typeof blueprint.secondary_keywords === 'string' ? JSON.parse(blueprint.secondary_keywords) : blueprint.secondary_keywords;
        if (Array.isArray(secKeywords) && secKeywords.length > 0) {
          doc.font('Helvetica-Bold').text('Secondary Keywords: ', { continued: true }).font('Helvetica').text(secKeywords.join(', '));
          doc.moveDown(0.5);
        }

        const entities = typeof blueprint.entities === 'string' ? JSON.parse(blueprint.entities) : blueprint.entities;
        if (Array.isArray(entities) && entities.length > 0) {
          doc.font('Helvetica-Bold').text('Entities to Include: ', { continued: true }).font('Helvetica').text(entities.join(', '));
          doc.moveDown(0.5);
        }

        // Internal Links
        const internalLinks = typeof blueprint.internal_links === 'string' ? JSON.parse(blueprint.internal_links) : blueprint.internal_links;
        if (Array.isArray(internalLinks) && internalLinks.length > 0) {
          doc.font('Helvetica-Bold').text('Internal Linking Strategy:');
          internalLinks.forEach(link => {
            doc.font('Helvetica').text(`• ${link.target_page} (Anchor: ${link.suggested_anchor_topic})`, { indent: 15 });
          });
          doc.moveDown(0.5);
        }

        // Trust Elements
        const trustElements = typeof blueprint.trust_elements === 'string' ? JSON.parse(blueprint.trust_elements) : blueprint.trust_elements;
        if (Array.isArray(trustElements) && trustElements.length > 0) {
          doc.font('Helvetica-Bold').text('Trust Elements (E-E-A-T):');
          trustElements.forEach(trust => {
            doc.font('Helvetica').text(`• ${trust}`, { indent: 15 });
          });
          doc.moveDown(0.5);
        }

        // Differentiation
        const differentiation = typeof blueprint.differentiation_strategy === 'string' ? JSON.parse(blueprint.differentiation_strategy) : blueprint.differentiation_strategy;
        if (Array.isArray(differentiation) && differentiation.length > 0) {
          doc.font('Helvetica-Bold').text('Differentiation Strategy:');
          differentiation.forEach(diff => {
            doc.font('Helvetica').text(`• ${diff}`, { indent: 15 });
          });
          doc.moveDown(0.5);
        }
        // Content Structure (H1, H2, H3)
        const bp_h1 = typeof blueprint.h1 === 'string' ? JSON.parse(blueprint.h1) : blueprint.h1;
        const bp_sections = typeof blueprint.sections === 'string' ? JSON.parse(blueprint.sections) : blueprint.sections;
        
        if (bp_h1 && bp_h1.heading) {
          doc.font('Helvetica-Bold').text('Content Structure (Heading Hierarchy):');
          doc.moveDown(0.5);
          
          doc.font('Helvetica-Bold').text(`H1: ${bp_h1.heading}`, { indent: 10 });
          
          if (Array.isArray(bp_sections)) {
            bp_sections.forEach(sec => {
              const prefix = sec.type === 'H3' ? 'H3:' : 'H2:';
              const indent = sec.type === 'H3' ? 40 : 25;
              const isBold = sec.type !== 'H3';
              
              doc.font(isBold ? 'Helvetica-Bold' : 'Helvetica').text(`${prefix} ${sec.heading}`, { indent: indent });
            });
          }
          doc.moveDown(0.5);
        }
        
        doc.moveDown(1);
      }

      // Meta Data Section
      doc.fillColor(primaryColor).fontSize(14).font('Helvetica-Bold').text('Phase 1.4: Meta Information');
      doc.moveTo(50, doc.y + 5).lineTo(doc.page.width - 50, doc.y + 5).strokeColor('#cbd5e1').stroke();
      doc.moveDown(1);
      
      doc.fillColor(textColor).fontSize(11).font('Helvetica-Bold').text('URL: ', { continued: true }).font('Helvetica').text(draft.url || '');
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').text('Meta Title: ', { continued: true }).font('Helvetica').text(draft.meta_title || '');
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').text('Meta Description: ', { continued: true }).font('Helvetica').text(draft.meta_description || '');
      doc.moveDown(2);

      // Content Body
      doc.fillColor(primaryColor).fontSize(14).font('Helvetica-Bold').text('Content Body');
      doc.moveTo(50, doc.y + 5).lineTo(doc.page.width - 50, doc.y + 5).strokeColor('#cbd5e1').stroke();
      doc.moveDown(1);

      doc.fillColor(textColor).fontSize(20).font('Helvetica-Bold').text(draft.h1 || 'Missing H1');
      doc.moveDown(1);

      const sections = typeof draft.sections === 'string' ? JSON.parse(draft.sections) : draft.sections;
      
      if (Array.isArray(sections)) {
        sections.forEach(sec => {
          if (sec.section_type !== 'intro') {
            doc.fontSize(sec.section_type === 'H3' ? 14 : 16).font('Helvetica-Bold').text(sec.heading);
            doc.moveDown(0.5);
          }
          doc.fontSize(11).font('Helvetica').text(sec.content || '', { align: 'justify' });
          doc.moveDown(1.5);
        });
      }

      const faqs = typeof draft.faqs === 'string' ? JSON.parse(draft.faqs) : draft.faqs;
      if (Array.isArray(faqs) && faqs.length > 0) {
        doc.fillColor(primaryColor).fontSize(14).font('Helvetica-Bold').text('Frequently Asked Questions');
        doc.moveTo(50, doc.y + 5).lineTo(doc.page.width - 50, doc.y + 5).strokeColor('#cbd5e1').stroke();
        doc.moveDown(1);

        doc.fillColor(textColor);
        faqs.forEach(faq => {
          doc.fontSize(12).font('Helvetica-Bold').text(faq.question);
          doc.moveDown(0.5);
          doc.fontSize(11).font('Helvetica').text(faq.answer || '', { align: 'justify' });
          doc.moveDown(1);
        });
      }

      doc.end();
    });

    const safeFilename = draft.keyword.replace(/[^a-zA-Z0-9-]/g, '-').toLowerCase();

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeFilename}-seo-content.pdf"`,
      },
    });

  } catch (error) {
    console.error('Error generating PDF:', error);
    return NextResponse.json({ error: 'Failed to generate PDF report' }, { status: 500 });
  }
}
