export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { auth } from '@/lib/auth';
import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';

// Fields to always omit from responses
const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  lastLoginAt: true,
} as const;

type RouteParams = { params: { id: string } };

// ---------------------------------------------------------------------------
// GET /api/users/[id]  — Get single user (OWNER only)
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (session.user.role !== 'OWNER') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const user = await prisma.user.findUnique({
      where:  { id: params.id },
      select: userSelect,
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({ data: user });
  } catch (error) {
    console.error('[GET /api/users/[id]]', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// PUT /api/users/[id]  — Update user (OWNER only)
// ---------------------------------------------------------------------------
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (session.user.role !== 'OWNER') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Fetch current user record for before-data snapshot and validation
    const existing = await prisma.user.findUnique({
      where:  { id: params.id },
      select: userSelect,
    });

    if (!existing) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const body = await request.json();
    const { name, email, password, role, isActive } = body;

    // Prevent the owner from changing their own role (lockout protection)
    if (role !== undefined && params.id === session.user.id) {
      return NextResponse.json(
        { error: 'You cannot change your own role' },
        { status: 403 },
      );
    }

    // Validate role if provided
    if (role !== undefined) {
      const validRoles: UserRole[] = ['OWNER', 'MANAGER', 'SALES_REP', 'CASHIER', 'ACCOUNTANT', 'WAREHOUSE'];
      if (!validRoles.includes(role as UserRole)) {
        return NextResponse.json(
          { error: `Invalid role. Must be one of: ${validRoles.join(', ')}` },
          { status: 400 },
        );
      }
    }

    // Check email uniqueness if email is being changed
    if (email !== undefined && email !== existing.email) {
      const emailTaken = await prisma.user.findUnique({ where: { email } });
      if (emailTaken) {
        return NextResponse.json({ error: 'Email already in use' }, { status: 409 });
      }
    }

    // Build update payload
    const updateData: Record<string, unknown> = {};
    if (name     !== undefined) updateData.name     = name;
    if (email    !== undefined) updateData.email    = email;
    if (role     !== undefined) updateData.role     = role as UserRole;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (password !== undefined) {
      updateData.hashedPassword = await bcrypt.hash(password, 12);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where:  { id: params.id },
        data:   updateData,
        select: userSelect,
      });

      await tx.auditLog.create({
        data: {
          userId:     session.user.id,
          userName:   session.user.name ?? session.user.email ?? 'Unknown',
          action:     'UPDATE',
          entityType: 'USER',
          entityId:   params.id,
          beforeData: existing,
          afterData:  user,
        },
      });

      return user;
    });

    return NextResponse.json({ data: updated });
  } catch (error) {
    console.error('[PUT /api/users/[id]]', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/users/[id]  — Soft-delete user (OWNER only)
// ---------------------------------------------------------------------------
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();

    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (session.user.role !== 'OWNER') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Prevent self-deletion
    if (params.id === session.user.id) {
      return NextResponse.json(
        { error: 'You cannot delete your own account' },
        { status: 403 },
      );
    }

    const existing = await prisma.user.findUnique({
      where:  { id: params.id },
      select: userSelect,
    });

    if (!existing) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: params.id },
        data:  { isActive: false },
      });

      await tx.auditLog.create({
        data: {
          userId:     session.user.id,
          userName:   session.user.name ?? session.user.email ?? 'Unknown',
          action:     'DELETE',
          entityType: 'USER',
          entityId:   params.id,
          beforeData: existing,
          afterData:  { isActive: false },
        },
      });
    });

    return NextResponse.json({ message: 'User deactivated successfully' });
  } catch (error) {
    console.error('[DELETE /api/users/[id]]', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
