import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import Decimal from 'decimal.js';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const shareholder = await prisma.shareholder.findUnique({
      where: { id: params.id },
      include: {
        withdrawals: {
          include: {
            account: { select: { id: true, nameAr: true, nameEn: true, currency: true } },
          },
          orderBy: { transactionDate: 'desc' },
        },
      },
    });

    if (!shareholder) {
      return NextResponse.json({ error: 'Shareholder not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        ...shareholder,
        contributedCapital: Number(shareholder.contributedCapital),
        exchangeRate: Number(shareholder.exchangeRate),
        contributedBase: Number(shareholder.contributedBase),
        ownershipPct: Number(shareholder.ownershipPct),
        withdrawals: shareholder.withdrawals.map((w) => ({
          ...w,
          amount: Number(w.amount),
          exchangeRate: Number(w.exchangeRate),
          amountBase: Number(w.amountBase),
        })),
      },
    });
  } catch (error: any) {
    console.error('Error fetching shareholder:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch shareholder' },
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

    const existing = await prisma.shareholder.findUnique({ where: { id: params.id } });
    if (!existing) {
      return NextResponse.json({ error: 'Shareholder not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      nameAr,
      nameEn,
      phone,
      email,
      nationalId,
      contributedCapital,
      currency,
      exchangeRate,
      ownershipPct,
      isActive,
      notes,
    } = body;

    const setting = await prisma.setting.findUnique({ where: { key: 'defaultCurrency' } });
    const baseCurrency = setting?.value?.trim() || 'EGP';

    const nextCurrency = currency !== undefined ? String(currency).trim() : existing.currency;
    const nextCap =
      contributedCapital !== undefined
        ? new Decimal(contributedCapital)
        : new Decimal(existing.contributedCapital.toString());
    const nextFx =
      nextCurrency === baseCurrency
        ? new Decimal(1)
        : exchangeRate !== undefined
        ? new Decimal(exchangeRate)
        : new Decimal(existing.exchangeRate.toString());

    if (nextCap.lt(0) || nextFx.lte(0)) {
      return NextResponse.json(
        { error: 'Capital must be >= 0 and exchange rate > 0' },
        { status: 400 }
      );
    }

    const nextBase = nextCap.times(nextFx).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const nextPct =
      ownershipPct !== undefined
        ? new Decimal(ownershipPct)
        : new Decimal(existing.ownershipPct.toString());

    if (nextPct.lt(0) || nextPct.gt(100)) {
      return NextResponse.json(
        { error: 'Ownership percentage must be between 0 and 100' },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.shareholder.update({
        where: { id: params.id },
        data: {
          nameAr: nameAr !== undefined ? String(nameAr).trim() : existing.nameAr,
          nameEn: nameEn !== undefined ? String(nameEn).trim() : existing.nameEn,
          phone: phone !== undefined ? phone || null : existing.phone,
          email: email !== undefined ? email || null : existing.email,
          nationalId: nationalId !== undefined ? nationalId || null : existing.nationalId,
          contributedCapital: nextCap,
          currency: nextCurrency,
          exchangeRate: nextFx,
          contributedBase: nextBase,
          ownershipPct: nextPct,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
          notes: notes !== undefined ? notes || null : existing.notes,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'UPDATE',
          entityType: 'SHAREHOLDER',
          entityId: params.id,
          beforeData: {
            contributedBase: Number(existing.contributedBase),
            ownershipPct: Number(existing.ownershipPct),
            isActive: existing.isActive,
          },
          afterData: {
            contributedBase: nextBase.toNumber(),
            ownershipPct: nextPct.toNumber(),
            isActive: saved.isActive,
          },
        },
      });

      return saved;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating shareholder:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update shareholder' },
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
        { error: 'Only OWNER can delete shareholders' },
        { status: 403 }
      );
    }

    const existing = await prisma.shareholder.findUnique({
      where: { id: params.id },
      include: { _count: { select: { withdrawals: true } } },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Shareholder not found' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      if (existing._count.withdrawals > 0) {
        await tx.shareholder.update({
          where: { id: params.id },
          data: { isActive: false },
        });
      } else {
        await tx.shareholder.delete({ where: { id: params.id } });
      }

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: 'DELETE',
          entityType: 'SHAREHOLDER',
          entityId: params.id,
          beforeData: { code: existing.code, nameAr: existing.nameAr },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting shareholder:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete shareholder' },
      { status: 500 }
    );
  }
}
