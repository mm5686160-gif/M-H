import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import Decimal from 'decimal.js';

export const dynamic = 'force-dynamic';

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
        { error: 'Only OWNER can reverse/delete supplier payments' },
        { status: 403 }
      );
    }

    const existing = await prisma.supplierPayment.findUnique({
      where: { id: params.id },
      include: {
        account: { select: { id: true, currency: true, currentBalance: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }

    const setting = await prisma.setting.findUnique({
      where: { key: 'defaultCurrency' },
    });
    const baseCurrency = setting?.value?.trim() || 'EGP';

    const payAmount = new Decimal(existing.amount.toString());
    const amountBase = new Decimal(existing.amountEGP.toString());
    const fx = new Decimal(existing.exchangeGainLoss.toString());
    const payableRestoredBase = amountBase.plus(fx).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

    await prisma.$transaction(async (tx) => {
      await tx.supplier.update({
        where: { id: existing.supplierId },
        data: { currentBalance: { increment: payableRestoredBase } },
      });

      const accountRefund =
        existing.account.currency === existing.currency
          ? payAmount
          : existing.account.currency === baseCurrency
          ? amountBase
          : amountBase;

      const newBalance = new Decimal(existing.account.currentBalance.toString())
        .plus(accountRefund)
        .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

      await tx.financialAccount.update({
        where: { id: existing.accountId },
        data: { currentBalance: newBalance },
      });

      await tx.accountTransaction.create({
        data: {
          financialAccountId: existing.accountId,
          transactionDate: new Date(),
          transactionType: 'CREDIT',
          amount: accountRefund,
          balanceAfter: newBalance,
          reference: `عكس سداد ${existing.id}`,
          description: `إلغاء دفعة مورد (${payAmount.toFixed(2)} ${existing.currency})`,
          relatedEntityType: 'SUPPLIER',
          relatedEntityId: existing.supplierId,
        },
      });

      await tx.supplierPayment.delete({ where: { id: params.id } });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: 'DELETE',
          entityType: 'PAYMENT',
          entityId: params.id,
          beforeData: {
            supplierId: existing.supplierId,
            amount: payAmount.toNumber(),
            currency: existing.currency,
            amountEGP: amountBase.toNumber(),
            exchangeGainLoss: fx.toNumber(),
          },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting supplier payment:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete payment' },
      { status: 500 }
    );
  }
}
