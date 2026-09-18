import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { projectSchema, normalizeDomain } from '@/lib/seo/validations';
import { verifyWebsite } from '@/lib/seo/verifier';
import { requireAuthenticatedUser } from '@/lib/auth';

/**
 * @swagger
 * /api/projects:
 *   post:
 *     summary: Create a new project
 *     description: Creates a new SEO project and initiates website verification
 *     tags:
 *       - Projects
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - project_name
 *               - website_url
 *             properties:
 *               project_name:
 *                 type: string
 *               website_url:
 *                 type: string
 *               target_region:
 *                 type: string
 *               target_language:
 *                 type: string
 *     responses:
 *       201:
 *         description: Project created successfully
 *       400:
 *         description: Validation failed or invalid website URL
 *       500:
 *         description: Internal server error
 */
export async function POST(request) {
  try {
    const authContext = await requireAuthenticatedUser();
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const user = authContext.user;

    const body = await request.json();

    const validationResult = projectSchema.safeParse(body);
    
    if (!validationResult.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validationResult.error.format() },
        { status: 400 }
      );
    }

    const { project_name, website_url, target_region, target_language } = validationResult.data;
    const normalized_domain = normalizeDomain(website_url);

    if (!normalized_domain) {
      return NextResponse.json(
        { error: 'Invalid website URL format could not extract domain' },
        { status: 400 }
      );
    }

    // Assign project to the user's first organization
    const membership = await prisma.organizationMember.findFirst({
      where: { user_id: user.id },
      orderBy: { id: 'asc' }
    });

    if (!membership) {
      return NextResponse.json({ error: 'User does not belong to any organization' }, { status: 403 });
    }

    const newProject = await prisma.project.create({
      data: {
        project_name,
        website_url,
        normalized_domain,
        target_region,
        target_language,
        organization_id: membership.organization_id,
      },
    });

    // Run Verification
    const verificationData = await verifyWebsite(website_url);

    // Save Verification Results
    const verificationRecord = await prisma.websiteVerification.create({
      data: {
        project_id: newProject.id,
        checked_url: verificationData.checked_url,
        final_url: verificationData.final_url,
        status_code: verificationData.status_code,
        https_enabled: verificationData.https_enabled,
        redirect_chain: verificationData.redirect_chain.length > 0 ? JSON.stringify(verificationData.redirect_chain) : null,
        response_time_ms: verificationData.response_time_ms,
        canonical_url: verificationData.canonical_url,
        robots_exists: verificationData.robots_exists,
        robots_url: verificationData.robots_url,
        sitemap_exists: verificationData.sitemap_exists,
        sitemap_url: verificationData.sitemap_url,
        verification_status: verificationData.verification_status,
        error_message: verificationData.error_message
      }
    });

    return NextResponse.json({ data: newProject, verification: verificationRecord }, { status: 201 });
  } catch (error) {
    console.error('Error creating project:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * @swagger
 * /api/projects:
 *   get:
 *     summary: List all projects
 *     description: Retrieves a list of all projects, optionally filtered by status
 *     tags:
 *       - Projects
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *         description: Filter projects by status
 *     responses:
 *       200:
 *         description: A list of projects
 *       500:
 *         description: Internal server error
 */
export async function GET(request) {
  try {
    const authContext = await requireAuthenticatedUser();
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const user = authContext.user;

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');

    // Find all organizations the user belongs to
    const memberships = await prisma.organizationMember.findMany({
      where: { user_id: user.id },
    });
    const orgIds = memberships.map(m => m.organization_id);

    const whereClause = {
      organization_id: { in: orgIds }
    };
    if (status) {
      whereClause.status = status;
    }

    const projects = await prisma.project.findMany({
      where: whereClause,
      orderBy: { created_at: 'desc' },
    });

    return NextResponse.json({ data: projects }, { status: 200 });
  } catch (error) {
    console.error('Error listing projects:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
