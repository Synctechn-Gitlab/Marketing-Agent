import { describe, it, expect, vi } from 'vitest';
import { projectSchema, normalizeDomain } from '../src/lib/seo/validations';
import { POST } from '../src/app/api/projects/route';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    project: {
      create: vi.fn().mockResolvedValue({
        id: '123-abc',
        project_name: 'Test Project',
        website_url: 'https://www.example.com',
        normalized_domain: 'example.com',
        target_region: 'US',
        target_language: 'en',
        status: 'pending',
      }),
    },
    websiteVerification: {
      create: vi.fn().mockResolvedValue({ id: 'ver-123' }),
    }
  },
}));

vi.mock('@/lib/seo/verifier', () => ({
  verifyWebsite: vi.fn().mockResolvedValue({
    checked_url: 'https://www.example.com',
    final_url: 'https://www.example.com',
    status_code: 200,
    https_enabled: true,
    redirect_chain: [],
    response_time_ms: 100,
    canonical_url: 'https://www.example.com',
    robots_exists: true,
    robots_url: 'https://www.example.com/robots.txt',
    sitemap_exists: true,
    sitemap_url: 'https://www.example.com/sitemap.xml',
    verification_status: 'SUCCESS',
    error_message: null
  })
}));

describe('Project Validations', () => {
  it('should validate a correct project payload', () => {
    const payload = {
      project_name: 'My New Site',
      website_url: 'https://example.com',
      target_region: 'US',
      target_language: 'en',
    };
    
    const result = projectSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('should reject an invalid website URL', () => {
    const payload = {
      project_name: 'My New Site',
      website_url: 'not-a-url',
      target_region: 'US',
      target_language: 'en',
    };
    
    const result = projectSchema.safeParse(payload);
    expect(result.success).toBe(false);
    expect(result.error.issues[0].message).toBe('Must be a valid URL');
  });

  it('should normalize domains correctly', () => {
    expect(normalizeDomain('https://www.example.com/page?id=1')).toBe('example.com');
    expect(normalizeDomain('http://sub.domain.co.uk/path')).toBe('sub.domain.co.uk');
  });
});

describe('POST /api/projects', () => {
  it('should return 400 on invalid payload', async () => {
    const req = {
      json: async () => ({ project_name: 'Missing Fields' }),
    };
    
    const response = await POST(req);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe('Validation failed');
  });

  it('should return 201 on success', async () => {
    const req = {
      json: async () => ({
        project_name: 'Valid Project',
        website_url: 'https://www.example.com',
        target_region: 'UK',
        target_language: 'en',
      }),
    };

    const response = await POST(req);
    expect(response.status).toBe(201);
    const data = await response.json();
    expect(data.data.id).toBe('123-abc');
  });
});
