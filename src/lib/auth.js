import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from './prisma';

const SESSION_COOKIE_NAME = 'seo_agent_session';
const SESSION_EXPIRY_DAYS = 30;

// ==========================================
// Password Management
// ==========================================
export async function hashPassword(password) {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// ==========================================
// Session Management
// ==========================================

export async function createSession(userId) {
  // Generate a securely random session token (opaque string)
  const sessionToken = crypto.randomBytes(32).toString('hex');
  
  // Hash it with SHA-256 for database storage
  const tokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
  
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + SESSION_EXPIRY_DAYS);

  // Store the hash in DB
  await prisma.session.create({
    data: {
      user_id: userId,
      token_hash: tokenHash,
      expires_at: expiresAt,
    },
  });

  // Set the unhashed token in the cookie
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: expiresAt,
    path: '/',
  });

  return sessionToken;
}

export async function destroySession() {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  
  if (sessionToken) {
    const tokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
    await prisma.session.deleteMany({
      where: { token_hash: tokenHash }
    });
  }

  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * Retrieves the active session and user.
 * Returns { user, session } or null if invalid/expired.
 */
export async function getSession() {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  
  if (!sessionToken) return null;

  const tokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
  
  const session = await prisma.session.findUnique({
    where: { token_hash: tokenHash },
    include: { user: true },
  });

  if (!session) return null;

  // Check expiry
  if (session.expires_at < new Date()) {
    await prisma.session.delete({ where: { id: session.id } });
    return null;
  }

  return session;
}

// ==========================================
// Authorization Helpers
// ==========================================

/**
 * Ensures the request is authenticated.
 * Returns { user, error, status }
 */
export async function requireAuthenticatedUser() {
  const session = await getSession();
  
  if (!session) {
    return { error: 'Unauthorized', status: 401 };
  }
  
  return { user: session.user };
}

/**
 * Ensures the authenticated user has access to the specified project.
 * Validates ownership through Organization.
 * Returns { project, user, error, status }
 */
export async function requireProjectAccess(projectId) {
  const authContext = await requireAuthenticatedUser();
  if (authContext.error) return authContext;

  const user = authContext.user;

  // Find the project and its organization
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { organization: true },
  });

  if (!project) {
    return { error: 'Project not found', status: 404 };
  }

  // Check if the user is a member of the project's organization
  const membership = await prisma.organizationMember.findUnique({
    where: {
      user_id_organization_id: {
        user_id: user.id,
        organization_id: project.organization_id,
      },
    },
  });

  if (!membership) {
    // Return 404 instead of 403 to avoid resource enumeration (leaking that the project exists)
    return { error: 'Project not found', status: 404 };
  }

  return { project, user };
}
