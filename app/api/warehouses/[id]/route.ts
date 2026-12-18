import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const warehouse = await prisma.warehouse.findUnique({
      where: { id: params.id },
      include: {
        _count: {
          select: { productWarehouses: true },
        },
      },
    });

    if (!warehouse) {
      return NextResponse.json({ error: 'Warehouse not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: warehouse });
  } catch (error: any) {
    console.error('Error fetching warehouse:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch warehouse' },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!['OWNER', 'MANAGER'].includes(session.user.role ?? '')) {
      return NextResponse.json(
        { error: 'Only OWNER or MANAGER can update warehouses' },
        { status: 403 }
      );
    }

    const existing = await prisma.warehouse.findUnique({
      where: { id: params.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Warehouse not found' }, { status: 404 });
    }

    const body = await req.json();
    const { nameAr, nameEn, location, isActive } = body;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.warehouse.update({
        where: { id: params.id },
        data: {
          nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
          nameEn: nameEn !== undefined ? String(nameEn).trim() : existing.nameEn,
          location:
            location !== undefined
              ? location
                ? String(location).trim()
                : null
              : existing.location,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'UPDATE',
          entityType: 'WAREHOUSE',
          entityId: params.id,
          beforeData: {
            nameAr: existing.nameAr,
            nameEn: existing.nameEn,
            location: existing.location,
            isActive: existing.isActive,
          },
          afterData: {
            nameAr: saved.nameAr,
            nameEn: saved.nameEn,
            location: saved.location,
            isActive: saved.isActive,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating warehouse:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update warehouse' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (session.user.role !== 'OWNER') {
      return NextResponse.json(
        { error: 'Only OWNER can delete warehouses' },
        { status: 403 }
      );
    }

    const existing = await prisma.warehouse.findUnique({
      where: { id: params.id },
      include: {
        _count: {
          select: { productWarehouses: true },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Warehouse not found' }, { status: 404 });
    }

    if (existing._count.productWarehouses > 0) {
      const stockSum = await prisma.productWarehouse.aggregate({
        where: { warehouseId: params.id },
        _sum: { quantityOnHand: true },
      });
      if (Number(stockSum._sum.quantityOnHand ?? 0) > 0) {
        return NextResponse.json(
          { error: 'لا يمكن حذف مستودع يحتوي على مخزون' },
          { status: 409 }
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.warehouse.update({
        where: { id: params.id },
        data: { isActive: false },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: 'DELETE',
          entityType: 'WAREHOUSE',
          entityId: params.id,
          beforeData: { nameAr: existing.nameAr, nameEn: existing.nameEn },
          afterData: { isActive: false },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting warehouse:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete warehouse' },
      { status: 500 }
    );
  }
}
