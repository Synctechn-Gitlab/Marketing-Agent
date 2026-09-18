import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { generateAuthUrl } from '@/lib/seo/gsc';

import { cookies } from 'next/headers';
import crypto from 'crypto';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const state = crypto.randomUUID();
    
    const cookieStore = await cookies();
    cookieStore.set('gsc_oauth_state', JSON.stringify({ state, projectId }), {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 10 // 10 minutes
    });

    const authUrl = generateAuthUrl(state);
    return NextResponse.redirect(authUrl);
  } catch (error) {
    console.error('GSC Auth Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
