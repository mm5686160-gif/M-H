import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { generateCode } from '@/lib/utils';
import Decimal from 'decimal.js';

export const dynamic = 'force-dynamic';

async function getDefaultBaseCurrency(): Promise<string> {
  const setting = await prisma.setting.findUnique({
    where: { key: 'defaultCurrency' },
  });
  return setting?.value?.trim() || 'EGP';
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get('includeInactive') === 'true';
    const baseCurrency =
      searchParams.get('baseCurrency')?.trim() || (await getDefaultBaseCurrency());

    const shareholders = await prisma.shareholder.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: {
        withdrawals: {
          where: { status: { not: 'CANCELLED' } },
          select: {
            id: true,
            type: true,
            amount: true,
            currency: true,
            amountBase: true,
            status: true,
            transactionDate: true,
          },
        },
      },
      orderBy: [{ ownershipPct: 'desc' }, { createdAt: 'asc' }],
    });

    let totalCapitalBase = new Decimal(0);
    let totalWithdrawalsBase = new Decimal(0);
    let totalOwnershipPct = new Decimal(0);

    const data = shareholders.map((sh) => {
      const capBase = new Decimal(sh.contributedBase.toString());
      const pct = new Decimal(sh.ownershipPct.toString());

      let shWithdrawals = new Decimal(0);
      let shDistributions = new Decimal(0);

      for (const w of sh.withdrawals) {
        const amtBase = new Decimal(w.amountBase.toString());
        if (w.type === 'DISTRIBUTION') {
          shDistributions = shDistributions.plus(amtBase);
        } else {
          shWithdrawals = shWithdrawals.plus(amtBase);
        }
      }

      const shTotalOut = shWithdrawals.plus(shDistributions);
      const remainingBalance = capBase.minus(shTotalOut);

      if (sh.isActive) {
        totalCapitalBase = totalCapitalBase.plus(capBase);
        totalWithdrawalsBase = totalWithdrawalsBase.plus(shTotalOut);
        totalOwnershipPct = totalOwnershipPct.plus(pct);
      }

      return {
        id: sh.id,
        code: sh.code,
        nameAr: sh.nameAr,
        nameEn: sh.nameEn,
        phone: sh.phone,
        email: sh.email,
        nationalId: sh.nationalId,
        contributedCapital: Number(sh.contributedCapital),
        currency: sh.currency,
        exchangeRate: Number(sh.exchangeRate),
        contributedBase: capBase.toNumber(),
        ownershipPct: pct.toNumber(),
        totalWithdrawalsBase: shWithdrawals.toNumber(),
        totalDistributionsBase: shDistributions.toNumber(),
        totalOutBase: shTotalOut.toNumber(),
        remainingBalanceBase: remainingBalance.toNumber(),
        withdrawalsCount: sh.withdrawals.length,
        isActive: sh.isActive,
        notes: sh.notes,
        createdAt: sh.createdAt,
      };
    });

    const totalRemainingBase = totalCapitalBase.minus(totalWithdrawalsBase);
    const pctRounded = totalOwnershipPct.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    const ownershipValid =
      data.filter((d) => d.isActive).length === 0 || Math.abs(pctRounded - 100) <= 0.05;

    return NextResponse.json({
      success: true,
      baseCurrency,
      data,
      summary: {
        totalCapitalBase: totalCapitalBase.toDecimalPlaces(2).toNumber(),
        totalWithdrawalsBase: totalWithdrawalsBase.toDecimalPlaces(2).toNumber(),
        totalRemainingBase: totalRemainingBase.toDecimalPlaces(2).toNumber(),
        totalOwnershipPct: pctRounded,
        ownershipValid,
        activeCount: data.filter((d) => d.isActive).length,
      },
    });
  } catch (error: any) {
    console.error('Error fetching shareholders:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch shareholders' },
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
    if (!['OWNER', 'MANAGER', 'ACCOUNTANT'].includes(session.user.role ?? '')) {
      return NextResponse.json(
        { error: 'Only OWNER, MANAGER, or ACCOUNTANT can add shareholders' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      code: customCode,
      nameAr,
      nameEn,
      phone,
      email,
      nationalId,
      contributedCapital,
      currency,
      exchangeRate,
      ownershipPct,
      autoRecalculateOwnership,
      notes,
    } = body;

    if (!nameAr || !nameEn) {
      return NextResponse.json(
        { error: 'Arabic name and English name are required' },
        { status: 400 }
      );
    }

    const baseCurrency = await getDefaultBaseCurrency();
    const curr = (currency || baseCurrency).trim();
    const cap = new Decimal(contributedCapital || 0);
    if (cap.lt(0)) {
      return NextResponse.json(
        { error: 'Contributed capital cannot be negative' },
        { status: 400 }
      );
    }

    const fxRate =
      curr === baseCurrency ? new Decimal(1) : new Decimal(exchangeRate || 1);
    if (fxRate.lte(0)) {
      return NextResponse.json(
        { error: 'Exchange rate must be greater than 0' },
        { status: 400 }
      );
    }

    const contributedBase = cap.times(fxRate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    const pct = new Decimal(ownershipPct ?? 0);
    if (pct.lt(0) || pct.gt(100)) {
      return NextResponse.json(
        { error: 'Ownership percentage must be between 0 and 100' },
        { status: 400 }
      );
    }

    let code = customCode?.trim();
    if (!code) {
      const count = await prisma.shareholder.count();
      code = generateCode('SH-', count);
    }

    const existingCode = await prisma.shareholder.findUnique({ where: { code } });
    if (existingCode) {
      return NextResponse.json({ error: 'كود الشريك مسجل مسبقاً' }, { status: 409 });
    }

    const created = await prisma.$transaction(async (tx) => {
      const sh = await tx.shareholder.create({
        data: {
          code,
          nameAr: String(nameAr).trim(),
          nameEn: String(nameEn).trim(),
          phone: phone || null,
          email: email || null,
          nationalId: nationalId || null,
          contributedCapital: cap,
          currency: curr,
          exchangeRate: fxRate,
          contributedBase,
          ownershipPct: pct,
          notes: notes || null,
        },
      });

      if (autoRecalculateOwnership) {
        const allActive = await tx.shareholder.findMany({ where: { isActive: true } });
        const totalCap = allActive.reduce(
          (sum, item) => sum.plus(new Decimal(item.contributedBase.toString())),
          new Decimal(0)
        );
        if (totalCap.gt(0)) {
          for (const item of allActive) {
            const sharePct = new Decimal(item.contributedBase.toString())
              .dividedBy(totalCap)
              .times(100)
              .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
            await tx.shareholder.update({
              where: { id: item.id },
              data: { ownershipPct: sharePct },
            });
          }
        }
      }

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'CREATE',
          entityType: 'SHAREHOLDER',
          entityId: sh.id,
          afterData: {
            code,
            nameAr: sh.nameAr,
            contributedBase: contributedBase.toNumber(),
            ownershipPct: pct.toNumber(),
          },
        },
      });

      return sh;
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: any) {
    console.error('Error creating shareholder:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create shareholder' },
      { status: 500 }
    );
  }
}

// PATCH: Auto-recalculate all active shareholders' ownership percentages proportional to contributedBase
export async function PATCH() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!['OWNER', 'MANAGER', 'ACCOUNTANT'].includes(session.user.role ?? '')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    await prisma.$transaction(async (tx) => {
      const allActive = await tx.shareholder.findMany({ where: { isActive: true } });
      const totalCap = allActive.reduce(
        (sum, item) => sum.plus(new Decimal(item.contributedBase.toString())),
        new Decimal(0)
      );

      if (totalCap.lte(0)) {
        throw new Error('Total paid-in capital must be greater than 0 to auto-allocate percentages');
      }

      for (const item of allActive) {
        const sharePct = new Decimal(item.contributedBase.toString())
          .dividedBy(totalCap)
          .times(100)
          .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
        await tx.shareholder.update({
          where: { id: item.id },
          data: { ownershipPct: sharePct },
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error recalculating ownership:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to recalculate ownership' },
      { status: 500 }
    );
  }
}
