import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: { key: string } }
) {
  try {
    const setting = await prisma.setting.findUnique({
      where: { key: params.key },
    });

    if (!setting) {
      return NextResponse.json({ error: 'Setting not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: setting });
  } catch (error: any) {
    console.error('Error fetching setting:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch setting' },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { key: string } }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (session.user.role !== 'OWNER') {
      return NextResponse.json(
        { error: 'Only OWNER can update settings' },
        { status: 403 }
      );
    }

    const body = await req.json();
    if (body.value === undefined) {
      return NextResponse.json({ error: 'value is required' }, { status: 400 });
    }

    const value = String(body.value ?? '');
    const key = params.key;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.setting.findUnique({ where: { key } });
      const saved = await tx.setting.upsert({
        where: { key },
        update: { value, updatedBy: session.user.id },
        create: { key, value, updatedBy: session.user.id },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: existing ? 'UPDATE' : 'CREATE',
          entityType: 'SETTING',
          entityId: saved.id,
          beforeData: existing ? { key, value: existing.value } : undefined,
          afterData: { key, value },
        },
      });

      return saved;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating setting:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update setting' },
      { status: 500 }
    );
  }
}
