import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const rows = await prisma.setting.findMany({
      orderBy: { key: 'asc' },
    });

    const data: Record<string, string> = {};
    for (const row of rows) {
      data[row.key] = row.value;
    }

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('Error fetching settings:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch settings' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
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
    let entries: { key: string; value: string }[] = [];

    if (Array.isArray(body)) {
      entries = body;
    } else if (Array.isArray(body.settings)) {
      entries = body.settings;
    } else if (body.settings && typeof body.settings === 'object') {
      entries = Object.entries(body.settings).map(([key, value]) => ({
        key,
        value: String(value ?? ''),
      }));
    } else if (typeof body === 'object' && body !== null) {
      entries = Object.entries(body).map(([key, value]) => ({
        key,
        value: String(value ?? ''),
      }));
    }

    const validEntries = entries.filter(
      (item) => typeof item.key === 'string' && item.key.trim().length > 0
    );

    if (validEntries.length === 0) {
      return NextResponse.json(
        { error: 'No valid settings provided' },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      for (const item of validEntries) {
        const key = item.key.trim();
        const value = String(item.value ?? '');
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
      }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error updating settings:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update settings' },
      { status: 500 }
    );
  }
}
