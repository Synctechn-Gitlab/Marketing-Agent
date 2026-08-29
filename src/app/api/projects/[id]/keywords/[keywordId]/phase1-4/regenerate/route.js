import { NextResponse } from 'next/server';
import { regenerateSection } from '@/lib/seo/phase1-4';

export async function POST(request, { params }) {
  try {
    const resolvedParams = await params;
    const { id: projectId, keywordId } = resolvedParams;
    const body = await request.json();
    const { sectionId, userEdits } = body;

    if (!sectionId) {
      return NextResponse.json({ error: 'sectionId is required' }, { status: 400 });
    }

    await regenerateSection(projectId, keywordId, sectionId, userEdits);

    return NextResponse.json({ message: 'Section regenerated successfully' });
  } catch (error) {
    console.error('Phase 1.4 Regenerate Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
