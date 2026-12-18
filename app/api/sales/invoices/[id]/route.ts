import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import { canSeeCosts, canSeeProfit } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await auth();
    const userRole = session?.user?.role;
    const showCost = canSeeCosts(userRole);
    const showProfit = canSeeProfit(userRole);

    const invoice = await prisma.invoice.findUnique({
      where: { id: params.id },
      include: {
        customer: {
          select: {
            id: true,
            code: true,
            nameAr: true,
            nameEn: true,
            phone: true,
            whatsappNumber: true,
            address: true,
            governorate: true,
            taxNumber: true,
            currentBalanceEGP: true,
            creditLimitEGP: true,
          },
        },
        salesRep: { select: { id: true, user: { select: { name: true } } } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                barcode: true,
                nameAr: true,
                nameEn: true,
                unitOfMeasure: true,
                bearingSpec: true,
                sparePartSpec: true,
              },
            },
            warehouse: { select: { id: true, nameAr: true, nameEn: true } },
          },
        },
        payments: {
          include: {
            account: { select: { nameAr: true, nameEn: true } },
            cheque: true,
          },
        },
        deliveryNote: true,
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    const items = invoice.items.map((it) => ({
      ...it,
      quantity: Number(it.quantity),
      unitPrice: Number(it.unitPrice),
      discountPct: Number(it.discountPct),
      lineTotal: Number(it.lineTotal),
      costAtSale: showCost ? Number(it.costAtSale) : null,
      grossProfit: showProfit ? Number(it.grossProfit) : null,
      grossProfitPct: showProfit ? Number(it.grossProfitPct) : null,
    }));

    const data = {
      ...invoice,
      subtotal: Number(invoice.subtotal),
      discountTotal: Number(invoice.discountTotal),
      taxTotal: Number(invoice.taxTotal),
      grandTotal: Number(invoice.grandTotal),
      paidAmount: Number(invoice.paidAmount),
      balanceDue: Number(invoice.balanceDue),
      customer: {
        ...invoice.customer,
        currentBalanceEGP: Number(invoice.customer.currentBalanceEGP),
        creditLimitEGP: Number(invoice.customer.creditLimitEGP),
      },
      items,
      payments: invoice.payments.map((p) => ({
        ...p,
        amount: Number(p.amount),
      })),
    };

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error('Error fetching invoice details:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch invoice' },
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

    const allowedRoles = ['OWNER', 'MANAGER'];
    if (!allowedRoles.includes(session.user.role ?? '')) {
      return NextResponse.json(
        { error: 'Only OWNER or MANAGER can update invoices' },
        { status: 403 }
      );
    }

    const { id } = params;
    const body = await req.json();
    const { notes, dueDate, status } = body;

    const existing = await prisma.invoice.findUnique({
      where: { id },
      select: { id: true, invoiceNumber: true, status: true, notes: true, dueDate: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    // Block editing fully paid or cancelled invoices
    if (existing.status === 'PAID' || existing.status === 'CANCELLED') {
      return NextResponse.json(
        { error: `Cannot edit an invoice with status "${existing.status}"` },
        { status: 422 }
      );
    }

    // Only allow a limited set of status transitions
    const allowedStatusTransitions: Record<string, string[]> = {
      DRAFT:          ['DRAFT', 'ISSUED'],
      ISSUED:         ['ISSUED', 'OVERDUE', 'CANCELLED'],
      PARTIALLY_PAID: ['PARTIALLY_PAID', 'OVERDUE'],
      OVERDUE:        ['OVERDUE', 'CANCELLED'],
    };

    if (status && status !== existing.status) {
      const allowed = allowedStatusTransitions[existing.status] ?? [];
      if (!allowed.includes(status)) {
        return NextResponse.json(
          { error: `Cannot transition invoice from "${existing.status}" to "${status}"` },
          { status: 422 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.update({
        where: { id },
        data: {
          notes:   notes   !== undefined ? notes   : existing.notes,
          dueDate: dueDate !== undefined ? new Date(dueDate) : existing.dueDate,
          status:  status  !== undefined ? status  : existing.status,
        },
      });

      await tx.auditLog.create({
        data: {
          userId:     session.user.id,
          userName:   session.user.name || 'User',
          action:     'UPDATE',
          entityType: 'INVOICE',
          entityId:   id,
          beforeData: {
            notes:   existing.notes,
            dueDate: existing.dueDate,
            status:  existing.status,
          },
          afterData: { notes, dueDate, status },
        },
      });

      return invoice;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error('Error updating invoice:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update invoice' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (session.user.role !== 'OWNER') {
      return NextResponse.json(
        { error: 'Only OWNER can delete invoices' },
        { status: 403 }
      );
    }

    const { id } = params;

    const existing = await prisma.invoice.findUnique({
      where: { id },
      select: {
        id:            true,
        invoiceNumber: true,
        status:        true,
        payments: {
          select: { id: true },
          take:   1,
        },
        items: {
          select: {
            productId:   true,
            warehouseId: true,
            quantity:    true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    // Block deletion if any payments have been recorded
    if (existing.payments.length > 0) {
      return NextResponse.json(
        { error: 'Cannot delete an invoice that has associated payments. Cancel or reverse the payments first.' },
        { status: 422 }
      );
    }

    await prisma.$transaction(async (tx) => {
      // Reverse inventory deductions for each line item (restore stock)
      for (const item of existing.items) {
        await tx.productWarehouse.updateMany({
          where: {
            productId:   item.productId,
            warehouseId: item.warehouseId,
          },
          data: {
            quantityOnHand: { increment: item.quantity },
          },
        });
      }

      // Soft-delete: set status to CANCELLED (preserves the record and relations)
      await tx.invoice.update({
        where: { id },
        data:  { status: 'CANCELLED' },
      });

      await tx.auditLog.create({
        data: {
          userId:     session.user.id,
          userName:   session.user.name || 'User',
          action:     'DELETE',
          entityType: 'INVOICE',
          entityId:   id,
          beforeData: {
            invoiceNumber: existing.invoiceNumber,
            status:        existing.status,
          },
          afterData: { status: 'CANCELLED', reason: 'Deleted by OWNER' },
        },
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting invoice:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to delete invoice' },
      { status: 500 }
    );
  }
}
