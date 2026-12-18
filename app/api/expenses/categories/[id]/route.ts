import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const category = await prisma.expenseCategory.findUnique({
      where: { id: params.id },
      include: { _count: { select: { expenses: true } } },
    });

    if (!category) {
      return NextResponse.json(
        { error: 'Expense category not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: category });
  } catch (error: any) {
    console.error('Error fetching expense category:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Failed to fetch expense category',
      },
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
    if (!['OWNER', 'MANAGER', 'ACCOUNTANT'].includes(session.user.role ?? '')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const existing = await prisma.expenseCategory.findUnique({
      where: { id: params.id },
    });
    if (!existing) {
      return NextResponse.json(
        { error: 'Expense category not found' },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { nameAr, nameEn, sortOrder, isActive } = body;

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.expenseCategory.update({
        where: { id: params.id },
        data: {
          nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
          nameEn: nameEn !== undefined ? String(nameEn).trim() : existing.nameEn,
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
          entityType: 'EXPENSE_CATEGORY',
          entityId: params.id,
          beforeData: {
            nameAr: existing.nameAr,
            nameEn: existing.nameEn,
            isActive: existing.isActive,
          },
          afterData: {
            nameAr: saved.nameAr,
            nameEn: saved.nameEn,
            isActive: saved.isActive,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating expense category:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Failed to update expense category',
      },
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
        { error: 'Only OWNER can delete expense categories' },
        { status: 403 }
      );
    }

    const existing = await prisma.expenseCategory.findUnique({
      where: { id: params.id },
      include: { _count: { select: { expenses: true } } },
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Expense category not found' },
        { status: 404 }
      );
    }

    if (existing._count.expenses > 0) {
      return NextResponse.json(
        { error: 'لا يمكن حذف فئة مصروفات تحتوي على حركات مسجلة' },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.expenseCategory.update({
        where: { id: params.id },
        data: { isActive: false },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: 'DELETE',
          entityType: 'EXPENSE_CATEGORY',
          entityId: params.id,
          beforeData: { nameAr: existing.nameAr, nameEn: existing.nameEn },
          afterData: { isActive: false },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting expense category:', error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'Failed to delete expense category',
      },
      { status: 500 }
    );
  }
}
