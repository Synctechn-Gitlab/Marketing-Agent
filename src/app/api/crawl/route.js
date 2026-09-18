import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { runCrawlJob } from '@/lib/seo/crawler';
import { requireProjectAccess, requireAuthenticatedUser } from '@/lib/auth';
import { z } from 'zod';

const configSchema = z.object({
  max_pages: z.number().min(1).max(1000).optional(),
  max_depth: z.number().min(0).max(10).optional(),
  timeout: z.number().min(1000).max(30000).optional(),
  crawl_delay: z.number().min(0).max(10000).optional()
}).optional();

export async function POST(request) {
  try {
    const body = await request.json();
    const { project_id, start_url, config } = body;

    if (!project_id || !start_url) {
      return NextResponse.json({ error: 'project_id and start_url are required' }, { status: 400 });
    }

    const authContext = await requireProjectAccess(project_id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const configValidation = configSchema.safeParse(config || {});
    if (!configValidation.success) {
      return NextResponse.json({ error: 'Invalid config', details: configValidation.error.format() }, { status: 400 });
    }

    // Verify project exists
    const project = await prisma.project.findUnique({ where: { id: project_id } });
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const crawlJob = await prisma.crawlJob.create({
      data: {
        project_id,
        config: configValidation.data,
        status: 'pending'
      }
    });

    // Fire and forget crawler background execution
    runCrawlJob(crawlJob.id, project_id, start_url, configValidation.data).catch(console.error);

    return NextResponse.json({ data: crawlJob }, { status: 202 });
  } catch (error) {
    console.error('Error starting crawl:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const job_id = searchParams.get('job_id');
    const project_id = searchParams.get('project_id');

    if (job_id) {
      // Return specific job with all crawled pages
      const job = await prisma.crawlJob.findUnique({ 
        where: { id: job_id },
        include: { crawled_pages: true }
      });
      if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 });
      
      const authContext = await requireProjectAccess(job.project_id);
      if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

      return NextResponse.json({ data: job }, { status: 200 });
    }

    if (project_id) {
      const authContext = await requireProjectAccess(project_id);
      if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

      // Return list of jobs for a project
      const jobs = await prisma.crawlJob.findMany({ 
        where: { project_id },
        orderBy: { started_at: 'desc' }
      });
      return NextResponse.json({ data: jobs }, { status: 200 });
    }

    return NextResponse.json({ error: 'Provide job_id or project_id' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
