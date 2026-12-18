import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { canManagePurchases, calculateCrossCurrencySettlement } from '@/lib/utils';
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
    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get('supplierId');
    const poId = searchParams.get('poId');
    const baseCurrencyParam = searchParams.get('baseCurrency')?.trim();
    const baseCurrency = baseCurrencyParam || (await getDefaultBaseCurrency());

    const where: any = {};
    if (supplierId) where.supplierId = supplierId;
    if (poId) where.poId = poId;

    const [payments, purchaseOrders] = await Promise.all([
      prisma.supplierPayment.findMany({
        where,
        include: {
          supplier: { select: { id: true, nameAr: true, nameEn: true, defaultCurrency: true } },
          purchaseOrder: {
            select: {
              id: true,
              poNumber: true,
              currency: true,
              exchangeRate: true,
              subtotalForeign: true,
              subtotalEGP: true,
            },
          },
          account: { select: { id: true, nameAr: true, nameEn: true, accountType: true, currency: true } },
        },
        orderBy: { paymentDate: 'desc' },
      }),
      prisma.purchaseOrder.findMany({
        where: {
          status: { not: 'CANCELLED' },
          ...(supplierId ? { supplierId } : {}),
        },
        include: {
          supplier: { select: { id: true, nameAr: true, nameEn: true } },
          supplierPayments: {
            select: {
              id: true,
              amount: true,
              currency: true,
              exchangeRate: true,
              amountEGP: true,
              exchangeGainLoss: true,
            },
          },
        },
        orderBy: { orderDate: 'desc' },
      }),
    ]);

    const data = payments.map((p) => ({
      ...p,
      amount: Number(p.amount),
      exchangeRate: Number(p.exchangeRate),
      amountEGP: Number(p.amountEGP),
      exchangeGainLoss: Number(p.exchangeGainLoss),
      purchaseOrder: p.purchaseOrder
        ? {
            ...p.purchaseOrder,
            exchangeRate: Number(p.purchaseOrder.exchangeRate),
            subtotalForeign: Number(p.purchaseOrder.subtotalForeign),
            subtotalEGP: Number(p.purchaseOrder.subtotalEGP),
          }
        : null,
    }));

    const openPOs = purchaseOrders.map((po) => {
      const subtotalForeign = new Decimal(po.subtotalForeign.toString());
      const poRate = new Decimal(po.exchangeRate.toString());
      const bookedBase = new Decimal(po.subtotalEGP.toString());

      let paidBase = new Decimal(0);
      let settledBase = new Decimal(0);
      let realizedFX = new Decimal(0);

      for (const pay of po.supplierPayments) {
        const payBase = new Decimal(pay.amountEGP.toString());
        const fx = new Decimal(pay.exchangeGainLoss.toString());
        paidBase = paidBase.plus(payBase);
        realizedFX = realizedFX.plus(fx);
        settledBase = settledBase.plus(payBase).plus(fx);
      }

      const paidForeign = poRate.gt(0)
        ? settledBase.dividedBy(poRate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
        : new Decimal(0);
      const remainingForeign = Decimal.max(
        new Decimal(0),
        subtotalForeign.minus(paidForeign)
      ).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
      const remainingBookedBase = Decimal.max(
        new Decimal(0),
        bookedBase.minus(settledBase)
      ).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      return {
        id: po.id,
        poNumber: po.poNumber,
        supplierId: po.supplierId,
        supplier: po.supplier,
        status: po.status,
        orderDate: po.orderDate,
        currency: po.currency,
        exchangeRate: poRate.toNumber(),
        subtotalForeign: subtotalForeign.toNumber(),
        bookedBase: bookedBase.toNumber(),
        paidForeign: paidForeign.toNumber(),
        paidBase: paidBase.toNumber(),
        realizedFX: realizedFX.toNumber(),
        remainingForeign: remainingForeign.toNumber(),
        remainingBookedBase: remainingBookedBase.toNumber(),
      };
    });

    const totalPaidBase = data.reduce((sum, p) => sum + p.amountEGP, 0);
    const totalRealizedGainLoss = data.reduce((sum, p) => sum + p.exchangeGainLoss, 0);
    const foreignPaymentsCount = data.filter((p) => p.currency !== baseCurrency).length;
    const totalOpenPayablesBase = openPOs.reduce((sum, po) => sum + po.remainingBookedBase, 0);

    return NextResponse.json({
      success: true,
      baseCurrency,
      data,
      openPOs,
      summary: {
        totalPaidBase: Number(new Decimal(totalPaidBase).toDecimalPlaces(2)),
        totalRealizedGainLoss: Number(new Decimal(totalRealizedGainLoss).toDecimalPlaces(2)),
        foreignPaymentsCount,
        totalOpenPayablesBase: Number(new Decimal(totalOpenPayablesBase).toDecimalPlaces(2)),
      },
    });
  } catch (error: any) {
    console.error('Error fetching supplier payments:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch payments' },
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

    if (!canManagePurchases(session.user.role)) {
      return NextResponse.json(
        { error: 'You do not have permission to record supplier payments' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      supplierId,
      poId,
      paymentDate,
      amount,
      currency,
      exchangeRate,
      poSettlementRate,
      baseCurrency: requestedBaseCurrency,
      paymentMethod,
      accountId,
      chequeId,
      reference,
      notes,
    } = body;

    if (!supplierId || !amount || !currency || !paymentMethod || !accountId) {
      return NextResponse.json(
        { error: 'Supplier, amount, currency, payment method, and account are required' },
        { status: 400 }
      );
    }

    const baseCurrency = requestedBaseCurrency?.trim() || (await getDefaultBaseCurrency());
    const payAmount = new Decimal(amount);
    if (payAmount.lte(0)) {
      return NextResponse.json({ error: 'Amount must be greater than 0' }, { status: 400 });
    }

    const payRate =
      currency === baseCurrency
        ? new Decimal(1)
        : new Decimal(exchangeRate || 0);
    if (payRate.lte(0)) {
      return NextResponse.json({ error: 'Exchange rate must be greater than 0' }, { status: 400 });
    }

    let amountBase = payAmount.times(payRate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    let exchangeGainLoss = new Decimal(0);
    let payableSettledBase = amountBase;

    if (poId) {
      const po = await prisma.purchaseOrder.findUnique({ where: { id: poId } });
      if (!po) {
        return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 });
      }
      const settlement = calculateCrossCurrencySettlement({
        poCurrency: po.currency,
        poRateToBase: po.exchangeRate,
        paymentCurrency: currency,
        paymentAmount: payAmount,
        paymentRateToBase: payRate,
        baseCurrency,
        poSettlementRateToBase: poSettlementRate,
      });
      amountBase = settlement.amountBase;
      exchangeGainLoss = settlement.exchangeGainLoss;
      payableSettledBase = settlement.payableSettledBase;
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Supplier Payment
      const payment = await tx.supplierPayment.create({
        data: {
          supplierId,
          poId: poId || null,
          paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
          amount: payAmount,
          currency,
          exchangeRate: payRate,
          amountEGP: amountBase,
          paymentMethod,
          accountId,
          chequeId: chequeId || null,
          exchangeGainLoss,
          reference: reference || null,
          notes: notes || null,
        },
      });

      // 2. Decrement supplier balance by full settled payable in base currency (includes FX gain/loss reconciliation)
      await tx.supplier.update({
        where: { id: supplierId },
        data: {
          currentBalance: { decrement: payableSettledBase },
        },
      });

      // 3. Decrement FinancialAccount in the account's native currency
      const account = await tx.financialAccount.findUnique({ where: { id: accountId } });
      if (!account) {
        throw new Error('Financial account not found');
      }

      const accountDeduction =
        account.currency === currency
          ? payAmount
          : account.currency === baseCurrency
          ? amountBase
          : amountBase;

      const newBalance = new Decimal(account.currentBalance.toString())
        .minus(accountDeduction)
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      await tx.financialAccount.update({
        where: { id: accountId },
        data: { currentBalance: newBalance },
      });

      await tx.accountTransaction.create({
        data: {
          financialAccountId: accountId,
          transactionDate: paymentDate ? new Date(paymentDate) : new Date(),
          transactionType: 'DEBIT',
          amount: accountDeduction,
          balanceAfter: newBalance,
          reference: reference || `سداد مورد ${payment.id}`,
          description: `سداد للمورد (${payAmount.toFixed(2)} ${currency} @ ${payRate.toFixed(4)})`,
          relatedEntityType: 'SUPPLIER',
          relatedEntityId: supplierId,
        },
      });

      // 4. Audit Log
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'CREATE',
          entityType: 'PAYMENT',
          entityId: payment.id,
          afterData: {
            supplierId,
            poId: poId || null,
            amountForeign: payAmount.toNumber(),
            currency,
            baseCurrency,
            amountBase: amountBase.toNumber(),
            exchangeGainLoss: exchangeGainLoss.toNumber(),
            payableSettledBase: payableSettledBase.toNumber(),
          },
        },
      });

      return payment;
    });

    return NextResponse.json({ success: true, data: result }, { status: 201 });
  } catch (error: any) {
    console.error('Error creating supplier payment:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to create payment' },
      { status: 500 }
    );
  }
}
