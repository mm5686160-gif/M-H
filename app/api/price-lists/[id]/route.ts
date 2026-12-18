import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const priceList = await prisma.priceList.findUnique({
      where: { id: params.id },
      include: {
        _count: {
          select: { productPrices: true, customers: true },
        },
      },
    });

    if (!priceList) {
      return NextResponse.json(
        { error: 'Price list not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: priceList });
  } catch (error: any) {
    console.error('Error fetching price list:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch price list' },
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
        { error: 'Only OWNER or MANAGER can update price lists' },
        { status: 403 }
      );
    }

    const existing = await prisma.priceList.findUnique({
      where: { id: params.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: 'Price list not found' },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { nameAr, nameEn, type, isDefault, isActive } = body;

    const updated = await prisma.$transaction(async (tx) => {
      if (isDefault === true) {
        await tx.priceList.updateMany({
          where: { isDefault: true, id: { not: params.id } },
          data: { isDefault: false },
        });
      }

      const saved = await tx.priceList.update({
        where: { id: params.id },
        data: {
          nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
          nameEn: nameEn !== undefined ? String(nameEn).trim() : existing.nameEn,
          type: type !== undefined ? type : existing.type,
          isDefault:
            isDefault !== undefined ? Boolean(isDefault) : existing.isDefault,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'UPDATE',
          entityType: 'PRICE_LIST',
          entityId: params.id,
          beforeData: {
            nameAr: existing.nameAr,
            nameEn: existing.nameEn,
            type: existing.type,
            isDefault: existing.isDefault,
          },
          afterData: {
            nameAr: saved.nameAr,
            nameEn: saved.nameEn,
            type: saved.type,
            isDefault: saved.isDefault,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating price list:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update price list' },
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
        { error: 'Only OWNER can delete price lists' },
        { status: 403 }
      );
    }

    const existing = await prisma.priceList.findUnique({
      where: { id: params.id },
      include: {
        _count: { select: { customers: true } },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Price list not found' },
        { status: 404 }
      );
    }

    if (existing._count.customers > 0) {
      return NextResponse.json(
        { error: 'لا يمكن حذف قائمة أسعار مرتبطة بعملاء' },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.priceList.update({
        where: { id: params.id },
        data: { isActive: false, isDefault: false },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: 'DELETE',
          entityType: 'PRICE_LIST',
          entityId: params.id,
          beforeData: { nameAr: existing.nameAr, nameEn: existing.nameEn },
          afterData: { isActive: false },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting price list:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete price list' },
      { status: 500 }
    );
  }
}
