import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const warehouses = await prisma.warehouse.findMany({
      where: { isActive: true },
      include: {
        _count: {
          select: { productWarehouses: true },
        },
      },
      orderBy: { nameAr: 'asc' },
    });
    return NextResponse.json({ success: true, data: warehouses });
  } catch (error: any) {
    console.error('Error fetching warehouses:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch warehouses' },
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
    if (!['OWNER', 'MANAGER'].includes(session.user.role ?? '')) {
      return NextResponse.json(
        { error: 'Only OWNER or MANAGER can create warehouses' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { nameAr, nameEn, location } = body;

    if (!nameAr || !nameEn) {
      return NextResponse.json(
        { error: 'nameAr and nameEn are required' },
        { status: 400 }
      );
    }

    const warehouse = await prisma.$transaction(async (tx) => {
      const created = await tx.warehouse.create({
        data: {
          nameAr: String(nameAr).trim(),
          nameEn: String(nameEn).trim(),
          location: location ? String(location).trim() : null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'CREATE',
          entityType: 'WAREHOUSE',
          entityId: created.id,
          afterData: {
            nameAr: created.nameAr,
            nameEn: created.nameEn,
            location: created.location,
          },
        },
      });

      return created;
    });

    return NextResponse.json({ success: true, data: warehouse }, { status: 201 });
  } catch (error: any) {
    console.error('Error creating warehouse:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create warehouse' },
      { status: 500 }
    );
  }
}
