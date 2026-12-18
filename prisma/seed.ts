/**
 * Prisma Seed Script — Bearings & Spare Parts ERP
 * Minimal structural bootstrap only (no dummy transactions, no fake balances).
 * Run with: npm run db:seed
 */
import { PrismaClient, UserRole, PriceListType, AccountType } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting minimal ERP bootstrap...');

  // 1. Optional initial Owner user from environment variables
  const ownerEmail = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD;
  if (ownerEmail && ownerPassword) {
    const hashedPassword = await bcrypt.hash(ownerPassword, 12);
    await prisma.user.upsert({
      where: { email: ownerEmail },
      update: { hashedPassword, isActive: true, role: UserRole.OWNER },
      create: {
        name: process.env.SEED_OWNER_NAME || 'System Owner',
        email: ownerEmail,
        hashedPassword,
        role: UserRole.OWNER,
        isActive: true,
      },
    });
    console.log(`Bootstrap owner ensured: ${ownerEmail}`);
  }

  // 2. Default system settings (only create if missing)
  const defaultSettings: Record<string, string> = {
    companyNameAr: 'نظام إدارة المحامل وقطع الغيار',
    companyNameEn: 'Bearings & Spare Parts ERP',
    defaultCurrency: 'EGP',
    vatRate: '14',
    defaultPaymentTermsDays: '30',
  };

  for (const [key, value] of Object.entries(defaultSettings)) {
    await prisma.setting.upsert({
      where: { key },
      update: {},
      create: { key, value },
    });
  }

  // 3. Default warehouse if none exists
  const warehouseCount = await prisma.warehouse.count();
  if (warehouseCount === 0) {
    await prisma.warehouse.create({
      data: {
        nameAr: 'المستودع الرئيسي',
        nameEn: 'Main Warehouse',
        location: '',
        isActive: true,
      },
    });
  }

  // 4. Default financial account with zero balance if none exists
  const accountCount = await prisma.financialAccount.count();
  if (accountCount === 0) {
    await prisma.financialAccount.create({
      data: {
        nameAr: 'الخزينة الرئيسية',
        nameEn: 'Main Cash Box',
        accountType: AccountType.CASH,
        currency: defaultSettings.defaultCurrency,
        currentBalance: 0,
        isDefault: true,
        isActive: true,
      },
    });
  }

  // 5. Default price list if none exists
  const priceListCount = await prisma.priceList.count();
  if (priceListCount === 0) {
    await prisma.priceList.create({
      data: {
        nameAr: 'السعر الافتراضي',
        nameEn: 'Default Price List',
        type: PriceListType.RETAIL,
        isDefault: true,
        isActive: true,
      },
    });
  }

  console.log('Minimal ERP bootstrap completed.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
