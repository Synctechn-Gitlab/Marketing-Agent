import { describe, it, expect, vi, beforeEach } from 'vitest';
import { encrypt, decrypt } from '../src/lib/encryption';
import { prisma } from '../src/lib/prisma';
import { POST } from '../src/app/api/projects/[id]/gsc/select/route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: { findUnique: vi.fn() },
    googleSearchConsoleConnection: { update: vi.fn() }
  }
}));

vi.mock('@/lib/auth', () => ({
  requireProjectAccess: vi.fn().mockResolvedValue({ user: { id: 'test-user' } }),
  requireAuthenticatedUser: vi.fn().mockResolvedValue({ user: { id: 'test-user' } }),
}));

describe('GSC Integration & Encryption', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    process.env.ENCRYPTION_KEY = 'a'.repeat(64); // 32 bytes hex
  });

  it('encrypts and decrypts correctly', () => {
    const text = 'test-token-123';
    const encrypted = encrypt(text);
    expect(encrypted).not.toEqual(text);
    expect(encrypted.split(':').length).toBe(3);
    
    const decrypted = decrypt(encrypted);
    expect(decrypted).toBe(text);
  });

  it('returns null for empty strings', () => {
    expect(encrypt(null)).toBe(null);
    expect(decrypt(null)).toBe(null);
  });

  it('GSC Select: validates domain match successfully', async () => {
    prisma.project.findUnique.mockResolvedValueOnce({
      id: 'proj1',
      normalized_domain: 'example.com'
    });
    
    prisma.googleSearchConsoleConnection.update.mockResolvedValueOnce({
      connection_status: 'connected',
      gsc_property_id: 'sc-domain:example.com'
    });

    const request = new Request('http://localhost:3000/api/gsc/select', {
      method: 'POST',
      body: JSON.stringify({ siteUrl: 'sc-domain:example.com' })
    });

    const response = await POST(request, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.data.status).toBe('connected');
    expect(prisma.googleSearchConsoleConnection.update).toHaveBeenCalled();
  });

  it('GSC Select: rejects invalid domain match', async () => {
    prisma.project.findUnique.mockResolvedValueOnce({
      id: 'proj1',
      normalized_domain: 'example.com'
    });

    const request = new Request('http://localhost:3000/api/gsc/select', {
      method: 'POST',
      body: JSON.stringify({ siteUrl: 'sc-domain:other.com' })
    });

    const response = await POST(request, { params: Promise.resolve({ id: 'proj1' }) });
    const json = await response.json();

    expect(response.status).toBe(400);
    expect(json.error).toMatch(/does not match/);
    expect(prisma.googleSearchConsoleConnection.update).not.toHaveBeenCalled();
  });
});
