import { NextResponse } from 'next/server';
import { exchangeCodeForTokens } from '@/lib/seo/gsc';
import { requireProjectAccess } from '@/lib/auth';

import { cookies } from 'next/headers';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const state = searchParams.get('state');

    if (!code || !state) {
      return NextResponse.json({ error: 'Missing code or state parameter' }, { status: 400 });
    }

    const cookieStore = await cookies();
    const stateCookie = cookieStore.get('gsc_oauth_state')?.value;

    if (!stateCookie) {
      return NextResponse.json({ error: 'OAuth session expired or invalid' }, { status: 400 });
    }

    let parsedState;
    try {
      parsedState = JSON.parse(stateCookie);
    } catch (e) {
      return NextResponse.json({ error: 'Invalid OAuth state' }, { status: 400 });
    }

    if (parsedState.state !== state) {
      return NextResponse.json({ error: 'OAuth state mismatch (CSRF protection)' }, { status: 403 });
    }

    const projectId = parsedState.projectId;
    if (!projectId) {
      return NextResponse.json({ error: 'Project context lost' }, { status: 400 });
    }

    const authContext = await requireProjectAccess(projectId);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    // Clear the cookie now that we've validated the state
    cookieStore.delete('gsc_oauth_state');

    await exchangeCodeForTokens(code, projectId);

    // Redirect back to the project page after successful auth
    const redirectUrl = new URL(`/projects/${projectId}/keywords`, request.url);
    return NextResponse.redirect(redirectUrl);

  } catch (error) {
    console.error('GSC OAuth Callback Error:', error);
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}
