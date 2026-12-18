import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const category = await prisma.category.findUnique({
      where: { id: params.id },
      include: {
        children: {
          where: { isActive: true },
          orderBy: { sortOrder: 'asc' },
        },
        _count: {
          select: { products: true },
        },
      },
    });

    if (!category) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: category });
  } catch (error: any) {
    console.error('Error fetching category:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch category' },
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
        { error: 'Only OWNER or MANAGER can update categories' },
        { status: 403 }
      );
    }

    const existing = await prisma.category.findUnique({
      where: { id: params.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    const body = await req.json();
    const { nameAr, nameEn, productType, parentId, sortOrder, isActive } = body;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.category.update({
        where: { id: params.id },
        data: {
          nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
          nameEn: nameEn !== undefined ? String(nameEn).trim() : existing.nameEn,
          productType:
            productType !== undefined ? productType || null : existing.productType,
          parentId: parentId !== undefined ? parentId || null : existing.parentId,
          sortOrder:
            sortOrder !== undefined ? Number(sortOrder) : existing.sortOrder,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'UPDATE',
          entityType: 'CATEGORY',
          entityId: params.id,
          beforeData: {
            nameAr: existing.nameAr,
            nameEn: existing.nameEn,
            productType: existing.productType,
            isActive: existing.isActive,
          },
          afterData: {
            nameAr: saved.nameAr,
            nameEn: saved.nameEn,
            productType: saved.productType,
            isActive: saved.isActive,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating category:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update category' },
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
        { error: 'Only OWNER can delete categories' },
        { status: 403 }
      );
    }

    const existing = await prisma.category.findUnique({
      where: { id: params.id },
      include: {
        _count: {
          select: { products: true, children: true },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }

    if (existing._count.products > 0) {
      return NextResponse.json(
        { error: 'لا يمكن حذف فئة مرتبطة بمنتجات' },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      if (existing._count.children > 0) {
        await tx.category.update({
          where: { id: params.id },
          data: { isActive: false },
        });
      } else {
        await tx.category.delete({
          where: { id: params.id },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: 'DELETE',
          entityType: 'CATEGORY',
          entityId: params.id,
          beforeData: { nameAr: existing.nameAr, nameEn: existing.nameEn },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting category:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete category' },
      { status: 500 }
    );
  }
}
