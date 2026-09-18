import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { runGscSync } from '@/lib/seo/gsc-sync';

export async function POST(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;
    if (!projectId) return NextResponse.json({ error: 'Missing projectId' }, { status: 400 });

    const body = await request.json().catch(() => ({}));
    const syncType = body.type || 'incremental';
    
    if (syncType !== 'historical' && syncType !== 'incremental') {
      return NextResponse.json({ error: 'Invalid sync type' }, { status: 400 });
    }

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

    const connection = await prisma.googleSearchConsoleConnection.findUnique({
      where: { project_id: projectId }
    });

    if (!connection || connection.connection_status !== 'connected' || !connection.gsc_property_id) {
      return NextResponse.json({ error: 'Project does not have an active, connected Google Search Console property.' }, { status: 400 });
    }

    let startDate = new Date();
    let endDate = new Date();

    if (syncType === 'historical') {
      startDate.setMonth(startDate.getMonth() - 16); 
      endDate.setDate(endDate.getDate() - 2); 
    } else {
      startDate.setDate(startDate.getDate() - 3); 
      endDate.setDate(endDate.getDate() - 2);
    }
    
    const job = await prisma.gSCSyncJob.create({
      data: {
        project_id: projectId,
        sync_type: syncType,
        start_date: startDate,
        end_date: endDate,
        status: 'running',
        started_at: new Date()
      }
    });
    
    console.log(`[GSC Sync] Job created: ${job.id} for project: ${projectId}`);

    runGscSync(projectId, job.id, startDate, endDate).catch(console.error);

    return NextResponse.json({ success: true, message: 'Sync started', job_id: job.id }, { status: 202 });
  } catch (error) {
    console.error('GSC Sync POST Error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;

    const jobs = await prisma.gSCSyncJob.findMany({
      where: { project_id: projectId },
      orderBy: { started_at: 'desc' },
      take: 5
    });

    return NextResponse.json({ data: jobs }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
