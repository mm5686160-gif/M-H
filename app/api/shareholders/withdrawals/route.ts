import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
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
    const shareholderId = searchParams.get('shareholderId');
    const status = searchParams.get('status');

    const where: any = {};
    if (shareholderId && shareholderId !== 'ALL') where.shareholderId = shareholderId;
    if (status && status !== 'ALL') where.status = status;

    const withdrawals = await prisma.shareholderWithdrawal.findMany({
      where,
      include: {
        shareholder: { select: { id: true, code: true, nameAr: true, nameEn: true, ownershipPct: true } },
        account: { select: { id: true, nameAr: true, nameEn: true, currency: true } },
      },
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
    });

    const data = withdrawals.map((w) => ({
      ...w,
      amount: Number(w.amount),
      exchangeRate: Number(w.exchangeRate),
      amountBase: Number(w.amountBase),
      shareholder: {
        ...w.shareholder,
        ownershipPct: Number(w.shareholder.ownershipPct),
      },
    }));

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('Error fetching withdrawals:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch withdrawals' },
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
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const {
      mode, // 'SINGLE' | 'DISTRIBUTE_BY_OWNERSHIP'
      shareholderId,
      type,
      transactionDate,
      amount,
      currency,
      exchangeRate,
      paymentMethod,
      accountId,
      status,
      reference,
      notes,
    } = body;

    const baseCurrency = await getDefaultBaseCurrency();
    const curr = (currency || baseCurrency).trim();
    const amt = new Decimal(amount || 0);
    if (amt.lte(0)) {
      return NextResponse.json({ error: 'Amount must be greater than 0' }, { status: 400 });
    }

    const fxRate =
      curr === baseCurrency ? new Decimal(1) : new Decimal(exchangeRate || 0);
    if (fxRate.lte(0)) {
      return NextResponse.json(
        { error: 'Exchange rate must be greater than 0' },
        { status: 400 }
      );
    }

    const txDate = transactionDate ? new Date(transactionDate) : new Date();
    const txStatus = status || 'APPROVED';
    const txMethod = paymentMethod || 'CASH';

    if (mode === 'DISTRIBUTE_BY_OWNERSHIP') {
      const activeShareholders = await prisma.shareholder.findMany({
        where: { isActive: true },
        orderBy: { ownershipPct: 'desc' },
      });

      if (activeShareholders.length === 0) {
        return NextResponse.json(
          { error: 'No active shareholders found to allocate distribution' },
          { status: 400 }
        );
      }

      const totalPct = activeShareholders.reduce(
        (sum, s) => sum.plus(new Decimal(s.ownershipPct.toString())),
        new Decimal(0)
      );

      if (Math.abs(totalPct.toNumber() - 100) > 0.05) {
        return NextResponse.json(
          {
            error: `إجمالي نسب الملكية الحالي هو ${totalPct.toFixed(2)}% ويجب أن يساوي 100% قبل توزيع الأرباح تلقائياً`,
          },
          { status: 400 }
        );
      }

      const createdRows = await prisma.$transaction(async (tx) => {
        const results = [];
        for (const sh of activeShareholders) {
          const pct = new Decimal(sh.ownershipPct.toString());
          if (pct.lte(0)) continue;

          const shAmt = amt.times(pct).dividedBy(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
          const shBase = shAmt.times(fxRate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

          const row = await tx.shareholderWithdrawal.create({
            data: {
              shareholderId: sh.id,
              type: 'DISTRIBUTION',
              transactionDate: txDate,
              amount: shAmt,
              currency: curr,
              exchangeRate: fxRate,
              amountBase: shBase,
              paymentMethod: txMethod,
              accountId: accountId || null,
              status: txStatus,
              reference: reference || null,
              notes: notes || `توزيع بنسبة ${pct.toFixed(2)}%`,
              createdBy: session.user.id,
            },
          });

          if (txStatus === 'PAID' && accountId) {
            const acc = await tx.financialAccount.findUnique({ where: { id: accountId } });
            if (acc) {
              const deduction = acc.currency === curr ? shAmt : shBase;
              const newBal = new Decimal(acc.currentBalance.toString())
                .minus(deduction)
                .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
              await tx.financialAccount.update({
                where: { id: accountId },
                data: { currentBalance: newBal },
              });
              await tx.accountTransaction.create({
                data: {
                  financialAccountId: accountId,
                  transactionDate: txDate,
                  transactionType: 'DEBIT',
                  amount: deduction,
                  balanceAfter: newBal,
                  reference: reference || `توزيع أرباح ${sh.code}`,
                  description: `توزيع للشريك ${sh.nameAr} (${pct.toFixed(2)}%)`,
                  relatedEntityType: 'SHAREHOLDER',
                  relatedEntityId: sh.id,
                },
              });
            }
          }

          await tx.auditLog.create({
            data: {
              userId: session.user.id,
              userName: session.user.name || 'User',
              action: 'CREATE',
              entityType: 'SHAREHOLDER_WITHDRAWAL',
              entityId: row.id,
              afterData: {
                shareholderId: sh.id,
                type: 'DISTRIBUTION',
                amount: shAmt.toNumber(),
                amountBase: shBase.toNumber(),
                status: txStatus,
              },
            },
          });

          results.push(row);
        }
        return results;
      });

      return NextResponse.json({ success: true, data: createdRows }, { status: 201 });
    }

    // Single Withdrawal / Distribution
    if (!shareholderId) {
      return NextResponse.json({ error: 'Shareholder is required' }, { status: 400 });
    }

    const shareholder = await prisma.shareholder.findUnique({
      where: { id: shareholderId },
    });
    if (!shareholder) {
      return NextResponse.json({ error: 'Shareholder not found' }, { status: 404 });
    }

    const amountBase = amt.times(fxRate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.shareholderWithdrawal.create({
        data: {
          shareholderId,
          type: type === 'DISTRIBUTION' ? 'DISTRIBUTION' : 'WITHDRAWAL',
          transactionDate: txDate,
          amount: amt,
          currency: curr,
          exchangeRate: fxRate,
          amountBase,
          paymentMethod: txMethod,
          accountId: accountId || null,
          status: txStatus,
          reference: reference || null,
          notes: notes || null,
          createdBy: session.user.id,
        },
      });

      if (txStatus === 'PAID' && accountId) {
        const acc = await tx.financialAccount.findUnique({ where: { id: accountId } });
        if (acc) {
          const deduction = acc.currency === curr ? amt : amountBase;
          const newBal = new Decimal(acc.currentBalance.toString())
            .minus(deduction)
            .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
          await tx.financialAccount.update({
            where: { id: accountId },
            data: { currentBalance: newBal },
          });
          await tx.accountTransaction.create({
            data: {
              financialAccountId: accountId,
              transactionDate: txDate,
              transactionType: 'DEBIT',
              amount: deduction,
              balanceAfter: newBal,
              reference: reference || `سحب شريك ${shareholder.code}`,
              description: `سحب / توزيع للشريك ${shareholder.nameAr}`,
              relatedEntityType: 'SHAREHOLDER',
              relatedEntityId: shareholderId,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'CREATE',
          entityType: 'SHAREHOLDER_WITHDRAWAL',
          entityId: row.id,
          afterData: {
            shareholderId,
            type: row.type,
            amount: amt.toNumber(),
            currency: curr,
            amountBase: amountBase.toNumber(),
            status: txStatus,
          },
        },
      });

      return row;
    });

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (error: any) {
    console.error('Error creating withdrawal:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to record withdrawal' },
      { status: 500 }
    );
  }
}
