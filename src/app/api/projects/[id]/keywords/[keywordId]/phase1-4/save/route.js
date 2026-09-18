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

    if (userEdits && Object.keys(userEdits).length > 0) {
      const updatedSections = [...(draft.sections || [])];
      let hasChanges = false;
      for (const [secId, html] of Object.entries(userEdits)) {
        const secIndex = updatedSections.findIndex(s => s.section_id === secId);
        if (secIndex > -1 && updatedSections[secIndex].content !== html) {
          updatedSections[secIndex].content = html;
          hasChanges = true;
        }
      }
      
      if (hasChanges) {
        await prisma.contentDraft.update({
          where: { id: draftId },
          data: { sections: updatedSections }
        });
      }
    }

    return NextResponse.json({ message: 'Draft saved successfully' });
  } catch (error) {
    console.error('Phase 1.4 Save Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
