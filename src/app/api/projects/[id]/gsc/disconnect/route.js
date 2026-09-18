import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getOAuthClient } from '@/lib/seo/gsc';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const connection = await prisma.googleSearchConsoleConnection.findUnique({
      where: { project_id: projectId }
    });

    if (connection) {
      // Best effort to revoke the token if it exists
      if (connection.encrypted_refresh_token || connection.encrypted_access_token) {
        try {
          const oauth2Client = getOAuthClient();
          const tokenToRevoke = connection.encrypted_refresh_token 
            ? require('@/lib/encryption').decrypt(connection.encrypted_refresh_token)
            : require('@/lib/encryption').decrypt(connection.encrypted_access_token);
            
          await oauth2Client.revokeToken(tokenToRevoke);
        } catch (revokeError) {
          console.warn('Failed to revoke Google token upstream. Continuing disconnect...', revokeError.message);
        }
      }

      await prisma.googleSearchConsoleConnection.update({
        where: { project_id: projectId },
        data: {
          connection_status: 'disconnected',
          encrypted_access_token: null,
          encrypted_refresh_token: null,
          token_expiry: null,
          google_account_id: null,
          google_account_email: null,
          scopes: null,
          gsc_property_id: null
        }
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('GSC Disconnect Error:', error);
    return NextResponse.json({ error: 'Failed to disconnect Google Search Console' }, { status: 500 });
  }
}
