import { NextResponse } from 'next/server';
import { exchangeCodeForTokens } from '@/lib/seo/gsc';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const projectId = searchParams.get('state');

    if (!code || !projectId) {
      return NextResponse.json({ error: 'Missing code or state parameter' }, { status: 400 });
    }

    await exchangeCodeForTokens(code, projectId);

    // Redirect back to the project page after successful auth
    const redirectUrl = new URL(`/projects/${projectId}/keywords`, request.url);
    return NextResponse.redirect(redirectUrl);

  } catch (error) {
    console.error('GSC OAuth Callback Error:', error);
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}
