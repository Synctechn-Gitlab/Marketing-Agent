import { requireProjectAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;

    const connection = await prisma.googleSearchConsoleConnection.findUnique({
      where: { project_id: projectId }
    });

    if (!connection) {
      return NextResponse.json({ data: null }, { status: 200 });
    }

    return NextResponse.json({ 
      data: {
        status: connection.connection_status,
        gsc_property_id: connection.gsc_property_id,
        connected_at: connection.connected_at,
        last_sync_at: connection.last_sync_at
      }
    }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  try {

    const _authParams = await params;
    const authContext = await requireProjectAccess(_authParams.id);
    if (authContext.error) return NextResponse.json({ error: authContext.error }, { status: authContext.status });

    const resolvedParams = await params;
    const projectId = resolvedParams.id;

    await prisma.googleSearchConsoleConnection.deleteMany({
      where: { project_id: projectId }
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
