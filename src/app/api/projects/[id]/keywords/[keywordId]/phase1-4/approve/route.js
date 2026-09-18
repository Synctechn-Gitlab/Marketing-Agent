import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;
    const body = await request.json();
    const { draftId, userEdits } = body;

    const draft = await prisma.contentDraft.findUnique({
      where: { id: draftId }
    });

    if (!draft) {
      return NextResponse.json({ error: 'Draft not found' }, { status: 404 });
    }

    // Basic structural validation
    if (!draft.h1) {
      return NextResponse.json({ error: 'Validation failed: Missing H1' }, { status: 400 });
    }
    
    const sections = draft.sections || [];
    if (sections.length === 0) {
      return NextResponse.json({ error: 'Validation failed: No sections generated' }, { status: 400 });
    }

    const emptySections = sections.filter(s => !s.content || s.content.trim() === '');
    if (emptySections.length > 0) {
      return NextResponse.json({ error: 'Validation failed: Empty sections found' }, { status: 400 });
    }

    // Update draft with user edits if provided (optional save step before approval)
    if (userEdits && Object.keys(userEdits).length > 0) {
      const updatedSections = [...sections];
      for (const [secId, html] of Object.entries(userEdits)) {
        const secIndex = updatedSections.findIndex(s => s.section_id === secId);
        if (secIndex > -1) {
          updatedSections[secIndex].content = html;
        }
      }
      await prisma.contentDraft.update({
        where: { id: draftId },
        data: {
          sections: updatedSections,
          status: 'approved',
          approved_at: new Date()
        }
      });
    } else {
      await prisma.contentDraft.update({
        where: { id: draftId },
        data: {
          status: 'approved',
          approved_at: new Date()
        }
      });
    }

    return NextResponse.json({ message: 'Content Draft Approved' });
  } catch (error) {
    console.error('Phase 1.4 Approve Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
