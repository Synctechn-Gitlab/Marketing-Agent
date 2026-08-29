import { NextResponse } from 'next/server';
import { generateAuthUrl } from '@/lib/seo/gsc';

export async function GET(request, { params }) {
  try {
    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const authUrl = generateAuthUrl(projectId);
    return NextResponse.redirect(authUrl);
  } catch (error) {
    console.error('GSC Auth Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
