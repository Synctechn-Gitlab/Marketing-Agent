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

    // Fetch everything we know about this keyword
    const keyword = await prisma.keyword.findUnique({
      where: { id: keywordId },
      include: {
        metrics: {
          orderBy: { retrieved_at: 'desc' },
          take: 1
        },
        recommendation: true,
        page_setup: true,
        competitor_analyses: {
          include: {
            competitor_pages: {
              orderBy: { rank: 'asc' }
            }
          }
        }
      }
    });

    if (!keyword) {
      return NextResponse.json({ error: 'Keyword not found' }, { status: 404 });
    }

    const metrics = keyword.metrics[0] || {};
    const phase0 = keyword.recommendation;
    const phase1 = keyword.page_setup;
    const phase1_2 = keyword.competitor_analyses[0]; // Assuming only 1 active analysis

    // Build the PDF Report with improved UI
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
      doc.fillColor('white').fontSize(28).font('Helvetica-Bold').text('SEO Strategy Report', 50, 35);
      doc.fontSize(14).font('Helvetica').text(`Keyword: ${keyword.keyword}`, 50, 70);
      
      doc.y = 130;
      doc.fillColor(lightText).fontSize(10).text(`Generated on: ${new Date().toLocaleDateString()}`, { align: 'right' });
      doc.moveDown(1);

      // Section Helper
      const addSectionTitle = (title) => {
        doc.moveDown(1);
        doc.fillColor(primaryColor).fontSize(16).font('Helvetica-Bold').text(title);
        doc.moveTo(50, doc.y + 5).lineTo(doc.page.width - 50, doc.y + 5).strokeColor('#cbd5e1').stroke();
        doc.moveDown(1);
        doc.fillColor(textColor);
      };

      // Keyword Overview
      addSectionTitle('Keyword Overview');
      doc.fontSize(12).font('Helvetica-Bold').text('Target Region: ', { continued: true }).font('Helvetica').text(keyword.target_region);
      doc.font('Helvetica-Bold').text('Search Volume: ', { continued: true }).font('Helvetica').text(`${metrics.search_volume || 'N/A'}`);
      doc.font('Helvetica-Bold').text('Keyword Difficulty: ', { continued: true }).font('Helvetica').text(`${metrics.keyword_difficulty || 'N/A'}`);
      
      // Phase 0
      if (phase0 && phase0.selected_topic) {
        addSectionTitle('Phase 0: Content Strategy');
        doc.fontSize(12).font('Helvetica-Bold').text('Selected Topic: ', { continued: true }).font('Helvetica').text(phase0.selected_topic);
        doc.font('Helvetica-Bold').text('Content Type: ', { continued: true }).font('Helvetica').text(phase0.selected_content_type || 'N/A');
        
        const primaryTopic = typeof phase0.primary_topic === 'string' ? JSON.parse(phase0.primary_topic) : phase0.primary_topic;
        if (primaryTopic) {
          doc.moveDown(0.5);
          doc.font('Helvetica-Bold').text('Search Intent: ', { continued: true }).font('Helvetica').text(primaryTopic.search_intent);
          doc.font('Helvetica-Bold').text('Content Gap: ', { continued: true }).font('Helvetica').text(primaryTopic.content_gap);
        }
      }

      // Phase 1.1
      if (phase1) {
        addSectionTitle('Phase 1.1: Meta Data & URL');
        doc.fontSize(12).font('Helvetica-Bold').text('Target URL: ', { continued: true }).font('Helvetica').text(phase1.approved_url || phase1.recommended_url);
        doc.moveDown(0.5);
        doc.font('Helvetica-Bold').text('Meta Title: ', { continued: true }).font('Helvetica').text(phase1.approved_meta_title || phase1.recommended_meta_title);
        doc.moveDown(0.5);
        doc.font('Helvetica-Bold').text('Meta Description: ', { continued: true }).font('Helvetica').text(phase1.approved_meta_description || phase1.recommended_meta_description);
      }

      // Phase 1.2
      if (phase1_2) {
        doc.addPage();
        addSectionTitle('Phase 1.2: Competitor Intelligence');
        
        // Competitor Table
        if (phase1_2.comparison_table && phase1_2.comparison_table.rows) {
          const tableData = {
            title: "Our Page vs Top 3 Competitors",
            headers: ["Metric", "Our Page", "Competitor 1", "Competitor 2", "Competitor 3"],
            rows: phase1_2.comparison_table.rows.map(row => [
              row.metric || '',
              row.our_page || '',
              row.competitor_1 || '',
              row.competitor_2 || '',
              row.competitor_3 || ''
            ])
          };
          
          await doc.table(tableData, {
            prepareHeader: () => doc.font("Helvetica-Bold").fontSize(10),
            prepareRow: () => doc.font("Helvetica").fontSize(9),
            padding: 5
          });
        }
        
        // Competitor URLs
        doc.moveDown(1);
        doc.fontSize(14).font('Helvetica-Bold').text('Analyzed Competitors');
        doc.fontSize(10).font('Helvetica');
        phase1_2.competitor_pages.forEach(comp => {
          doc.text(`${comp.rank}. ${comp.domain} - ${comp.url}`);
        });

        // Content Gaps
        if (phase1_2.topic_gaps && phase1_2.topic_gaps.length > 0) {
          addSectionTitle('Content Gaps Identified');
          phase1_2.topic_gaps.forEach(gap => {
            const priority = gap.priority ? gap.priority.replace('_', ' ') : 'GAP';
            doc.fontSize(11).font('Helvetica-Bold').text(`[${priority}] ${gap.topic}`);
            doc.fontSize(11).font('Helvetica').text(gap.reason);
            doc.moveDown(0.5);
          });
        }

        // Final Strategy
        if (phase1_2.final_strategy) {
          addSectionTitle('Final Content Strategy');
          const strategy = phase1_2.final_strategy;
          
          if (strategy.must_cover && strategy.must_cover.length > 0) {
            doc.fontSize(12).font('Helvetica-Bold').text('Must Cover Topics:');
            doc.font('Helvetica');
            strategy.must_cover.forEach(m => doc.text(`• ${m}`));
            doc.moveDown(0.5);
          }
          
          if (strategy.different && strategy.different.length > 0) {
            doc.fontSize(12).font('Helvetica-Bold').text('Differentiation Opportunities:');
            doc.font('Helvetica');
            strategy.different.forEach(d => doc.text(`• ${d}`));
            doc.moveDown(0.5);
          }
        }
      }

      doc.end();
    });

    // Return as downloadable PDF file
    const safeFilename = `${keyword.keyword.replace(/[^a-z0-9]/gi, '_').toLowerCase()}-seo-report.pdf`;
    return new NextResponse(pdfBuffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${safeFilename}"`
      }
    });

  } catch (error) {
    console.error('Download Report Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
