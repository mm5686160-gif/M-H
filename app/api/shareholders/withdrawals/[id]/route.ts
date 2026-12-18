import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import Decimal from 'decimal.js';

export const dynamic = 'force-dynamic';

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

    const existing = await prisma.shareholderWithdrawal.findUnique({
      where: { id: params.id },
      include: { shareholder: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Withdrawal record not found' }, { status: 404 });
    }

    const body = await req.json();
    const nextStatus = body.status || existing.status;
    const nextAccountId = body.accountId !== undefined ? body.accountId : existing.accountId;

    const updated = await prisma.$transaction(async (tx) => {
      // If transitioning into PAID from a non-PAID status and an account is linked, deduct account
      if (existing.status !== 'PAID' && nextStatus === 'PAID' && nextAccountId) {
        const acc = await tx.financialAccount.findUnique({ where: { id: nextAccountId } });
        if (acc) {
          const amt = new Decimal(existing.amount.toString());
          const amtBase = new Decimal(existing.amountBase.toString());
          const deduction = acc.currency === existing.currency ? amt : amtBase;
          const newBal = new Decimal(acc.currentBalance.toString())
            .minus(deduction)
            .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

          await tx.financialAccount.update({
            where: { id: nextAccountId },
            data: { currentBalance: newBal },
          });

          await tx.accountTransaction.create({
            data: {
              financialAccountId: nextAccountId,
              transactionDate: new Date(),
              transactionType: 'DEBIT',
              amount: deduction,
              balanceAfter: newBal,
              reference: existing.reference || `صرف سحب ${existing.shareholder.code}`,
              description: `صرف مستحقات الشريك ${existing.shareholder.nameAr}`,
              relatedEntityType: 'SHAREHOLDER',
              relatedEntityId: existing.shareholderId,
            },
          });
        }
      }

      const saved = await tx.shareholderWithdrawal.update({
        where: { id: params.id },
        data: {
          status: nextStatus,
          accountId: nextAccountId || null,
          notes: body.notes !== undefined ? body.notes : existing.notes,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'User',
          action: 'UPDATE',
          entityType: 'SHAREHOLDER_WITHDRAWAL',
          entityId: params.id,
          beforeData: { status: existing.status },
          afterData: { status: saved.status },
        },
      });

      return saved;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating withdrawal:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update withdrawal' },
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
        { error: 'Only OWNER can delete withdrawal records' },
        { status: 403 }
      );
    }

    const existing = await prisma.shareholderWithdrawal.findUnique({
      where: { id: params.id },
      include: { shareholder: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Withdrawal record not found' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      // If it was already PAID from an account, refund the account balance
      if (existing.status === 'PAID' && existing.accountId) {
        const acc = await tx.financialAccount.findUnique({ where: { id: existing.accountId } });
        if (acc) {
          const amt = new Decimal(existing.amount.toString());
          const amtBase = new Decimal(existing.amountBase.toString());
          const refund = acc.currency === existing.currency ? amt : amtBase;
          const newBal = new Decimal(acc.currentBalance.toString())
            .plus(refund)
            .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

          await tx.financialAccount.update({
            where: { id: existing.accountId },
            data: { currentBalance: newBal },
          });

          await tx.accountTransaction.create({
            data: {
              financialAccountId: existing.accountId,
              transactionDate: new Date(),
              transactionType: 'CREDIT',
              amount: refund,
              balanceAfter: newBal,
              reference: `عكس سحب ${existing.shareholder.code}`,
              description: `إلغاء صرف الشريك ${existing.shareholder.nameAr}`,
              relatedEntityType: 'SHAREHOLDER',
              relatedEntityId: existing.shareholderId,
            },
          });
        }
      }

      await tx.shareholderWithdrawal.delete({ where: { id: params.id } });

      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          userName: session.user.name || 'Owner',
          action: 'DELETE',
          entityType: 'SHAREHOLDER_WITHDRAWAL',
          entityId: params.id,
          beforeData: {
            shareholderId: existing.shareholderId,
            amountBase: Number(existing.amountBase),
            status: existing.status,
          },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting withdrawal:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete withdrawal' },
      { status: 500 }
    );
  }
}
