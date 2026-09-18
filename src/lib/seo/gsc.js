import { google } from 'googleapis';
import { prisma } from '../prisma.js';
import { encrypt, decrypt } from '../encryption.js';

const SCOPES = [
  'https://www.googleapis.com/auth/webmasters.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile'
];

export function getOAuthClient() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/gsc/callback'
  );
}

export function generateAuthUrl(state) {
  const oauth2Client = getOAuthClient();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // Force consent to ensure we get a refresh token
    scope: SCOPES,
    state: state
  });
}

export async function exchangeCodeForTokens(code, projectId) {
  const oauth2Client = getOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  // Fetch Google User Info
  const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
  const userInfo = await oauth2.userinfo.get();
  
  await prisma.googleSearchConsoleConnection.upsert({
    where: { project_id: projectId },
    update: {
      encrypted_access_token: encrypt(tokens.access_token),
      encrypted_refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : undefined,
      token_expiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      connection_status: 'connected_pending_selection',
      google_account_id: userInfo.data.id,
      google_account_email: userInfo.data.email,
      scopes: tokens.scope,
      connected_at: new Date()
    },
    create: {
      project_id: projectId,
      encrypted_access_token: encrypt(tokens.access_token),
      encrypted_refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
      token_expiry: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      connection_status: 'connected_pending_selection',
      google_account_id: userInfo.data.id,
      google_account_email: userInfo.data.email,
      scopes: tokens.scope,
      connected_at: new Date()
    }
  });
}

export async function getAuthenticatedClient(projectId) {
  const connection = await prisma.googleSearchConsoleConnection.findUnique({
    where: { project_id: projectId }
  });

  if (!connection || !connection.encrypted_access_token) {
    throw new Error('Not connected to Google Search Console');
  }

  const oauth2Client = getOAuthClient();
  oauth2Client.setCredentials({
    access_token: decrypt(connection.encrypted_access_token),
    refresh_token: connection.encrypted_refresh_token ? decrypt(connection.encrypted_refresh_token) : null,
    expiry_date: connection.token_expiry ? connection.token_expiry.getTime() : null,
  });

  // Handle token refresh automatically
  oauth2Client.on('tokens', async (tokens) => {
    if (tokens.access_token) {
      const updateData = {
        encrypted_access_token: encrypt(tokens.access_token),
      };
      if (tokens.expiry_date) {
        updateData.token_expiry = new Date(tokens.expiry_date);
      }
      if (tokens.refresh_token) {
        updateData.encrypted_refresh_token = encrypt(tokens.refresh_token);
      }
      await prisma.googleSearchConsoleConnection.update({
        where: { project_id: projectId },
        data: updateData
      });
    }
  });

  const searchconsole = google.searchconsole({
    version: 'v1',
    auth: oauth2Client
  });

  return searchconsole;
}

export async function listAccessibleProperties(projectId) {
  try {
    const client = await getAuthenticatedClient(projectId);
    const response = await client.sites.list();
    return response.data.siteEntry || [];
  } catch (error) {
    if (error.code === 401 || (error.message && error.message.includes('invalid_grant'))) {
      await prisma.googleSearchConsoleConnection.update({
        where: { project_id: projectId },
        data: { connection_status: 'expired' }
      });
      throw new Error('Google authorization expired. Please reconnect.');
    }
    throw error;
  }
}
