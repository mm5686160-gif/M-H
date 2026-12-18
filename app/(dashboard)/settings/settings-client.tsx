'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Coins,
  Warehouse as WarehouseIcon,
  Users as UsersIcon,
  Receipt,
  Tag,
  Plus,
  Pencil,
  Trash2,
  Save,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';

type TabKey =
  | 'company'
  | 'financial'
  | 'warehouses'
  | 'users'
  | 'expenseCategories'
  | 'priceLists';

interface Warehouse {
  id: string;
  nameAr: string;
  nameEn: string;
  location: string | null;
  isActive: boolean;
  _count?: { productWarehouses: number };
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

interface ExpenseCategory {
  id: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
  isActive: boolean;
  _count?: { expenses: number };
}

interface PriceList {
  id: string;
  nameAr: string;
  nameEn: string;
  type: string;
  isDefault: boolean;
  isActive: boolean;
  _count?: { productPrices: number; customers: number };
}

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'مالك',
  MANAGER: 'مدير',
  SALES_REP: 'مندوب مبيعات',
  CASHIER: 'أمين صندوق',
  ACCOUNTANT: 'محاسب',
  WAREHOUSE: 'أمين مستودع',
};

const PRICE_LIST_TYPES: Record<string, string> = {
  WHOLESALE: 'جملة',
  SEMI_WHOLESALE: 'نصف جملة',
  RETAIL: 'قطاعي',
  VIP: 'عملاء VIP',
};

export default function SettingsClient({
  currentUserId,
}: {
  currentUserId?: string;
}) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>('company');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Settings key-value state
  const [settings, setSettings] = useState<Record<string, string>>({
    companyNameAr: 'المتحدة للمحامل وقطع الغيار',
    companyNameEn: 'EgyBearings ERP',
    companyPhone: '',
    companyAddress: '',
    companyTaxNumber: '',
    companyLogoUrl: '',
    companyNotes: '',
    defaultCurrency: 'EGP',
    vatRate: '14',
    defaultPaymentTermsDays: '30',
  });

  // Lists state
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>(
    []
  );
  const [priceLists, setPriceLists] = useState<PriceList[]>([]);

  // Modal state
  const [warehouseModal, setWarehouseModal] = useState<{
    open: boolean;
    editing: Warehouse | null;
    nameAr: string;
    nameEn: string;
    location: string;
  }>({ open: false, editing: null, nameAr: '', nameEn: '', location: '' });

  const [userModal, setUserModal] = useState<{
    open: boolean;
    editing: UserItem | null;
    name: string;
    email: string;
    password: string;
    role: string;
    isActive: boolean;
  }>({
    open: false,
    editing: null,
    name: '',
    email: '',
    password: '',
    role: 'SALES_REP',
    isActive: true,
  });

  const [expCatModal, setExpCatModal] = useState<{
    open: boolean;
    editing: ExpenseCategory | null;
    nameAr: string;
    nameEn: string;
    sortOrder: string;
  }>({ open: false, editing: null, nameAr: '', nameEn: '', sortOrder: '0' });

  const [priceListModal, setPriceListModal] = useState<{
    open: boolean;
    editing: PriceList | null;
    nameAr: string;
    nameEn: string;
    type: string;
    isDefault: boolean;
  }>({
    open: false,
    editing: null,
    nameAr: '',
    nameEn: '',
    type: 'WHOLESALE',
    isDefault: false,
  });

  const [deleteDialog, setDeleteDialog] = useState<{
    open: boolean;
    title: string;
    url: string;
    onSuccess: () => void;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, wRes, uRes, eRes, pRes] = await Promise.all([
        fetch('/api/settings'),
        fetch('/api/warehouses'),
        fetch('/api/users?limit=100'),
        fetch('/api/expenses/categories'),
        fetch('/api/price-lists'),
      ]);

      const [sJson, wJson, uJson, eJson, pJson] = await Promise.all([
        sRes.json(),
        wRes.json(),
        uRes.json(),
        eRes.json(),
        pRes.json(),
      ]);

      if (sJson.success && sJson.data) {
        setSettings((prev) => ({ ...prev, ...sJson.data }));
      }
      if (wJson.success) setWarehouses(wJson.data || []);
      if (uJson.success) setUsers(uJson.data || []);
      if (eJson.success) setExpenseCategories(eJson.data || []);
      if (pJson.success) setPriceLists(pJson.data || []);
    } catch (err: any) {
      toast({
        title: 'خطأ في التحميل',
        description: err.message || 'تعذر تحميل الإعدادات',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const saveSettingsKeys = async (keys: string[]) => {
    setSaving(true);
    try {
      const payload = keys.map((key) => ({
        key,
        value: settings[key] ?? '',
      }));
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: payload }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'فشل الحفظ');
      }
      toast({ title: 'تم الحفظ بنجاح', description: 'تم تحديث الإعدادات' });
    } catch (err: any) {
      toast({
        title: 'خطأ',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  // Warehouse submit
  const handleSaveWarehouse = async () => {
    if (!warehouseModal.nameAr.trim() || !warehouseModal.nameEn.trim()) {
      toast({
        title: 'بيانات ناقصة',
        description: 'يرجى إدخال الاسم بالعربية والإنجليزية',
        variant: 'destructive',
      });
      return;
    }
    setSaving(true);
    try {
      const isEdit = !!warehouseModal.editing;
      const url = isEdit
        ? `/api/warehouses/${warehouseModal.editing!.id}`
        : '/api/warehouses';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nameAr: warehouseModal.nameAr,
          nameEn: warehouseModal.nameEn,
          location: warehouseModal.location,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'فشل حفظ المستودع');
      }
      toast({
        title: isEdit ? 'تم التحديث' : 'تمت الإضافة',
        description: 'تم حفظ بيانات المستودع بنجاح',
      });
      setWarehouseModal({
        open: false,
        editing: null,
        nameAr: '',
        nameEn: '',
        location: '',
      });
      await loadAll();
    } catch (err: any) {
      toast({
        title: 'خطأ',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  // User submit
  const handleSaveUser = async () => {
    if (!userModal.name.trim() || !userModal.email.trim()) {
      toast({
        title: 'بيانات ناقصة',
        description: 'الاسم والبريد الإلكتروني مطلوبان',
        variant: 'destructive',
      });
      return;
    }
    if (!userModal.editing && !userModal.password) {
      toast({
        title: 'بيانات ناقصة',
        description: 'كلمة المرور مطلوبة للمستخدم الجديد',
        variant: 'destructive',
      });
      return;
    }
    setSaving(true);
    try {
      const isEdit = !!userModal.editing;
      const url = isEdit ? `/api/users/${userModal.editing!.id}` : '/api/users';
      const payload: Record<string, any> = {
        name: userModal.name,
        email: userModal.email,
        role: userModal.role,
        isActive: userModal.isActive,
      };
      if (userModal.password) payload.password = userModal.password;

      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'فشل حفظ المستخدم');
      }
      toast({
        title: isEdit ? 'تم التحديث' : 'تمت الإضافة',
        description: 'تم حفظ بيانات المستخدم بنجاح',
      });
      setUserModal({
        open: false,
        editing: null,
        name: '',
        email: '',
        password: '',
        role: 'SALES_REP',
        isActive: true,
      });
      await loadAll();
    } catch (err: any) {
      toast({
        title: 'خطأ',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  // Expense Category submit
  const handleSaveExpCat = async () => {
    if (!expCatModal.nameAr.trim() || !expCatModal.nameEn.trim()) {
      toast({
        title: 'بيانات ناقصة',
        description: 'يرجى إدخال الاسم بالعربية والإنجليزية',
        variant: 'destructive',
      });
      return;
    }
    setSaving(true);
    try {
      const isEdit = !!expCatModal.editing;
      const url = isEdit
        ? `/api/expenses/categories/${expCatModal.editing!.id}`
        : '/api/expenses/categories';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nameAr: expCatModal.nameAr,
          nameEn: expCatModal.nameEn,
          sortOrder: Number(expCatModal.sortOrder) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'فشل حفظ الفئة');
      }
      toast({
        title: isEdit ? 'تم التحديث' : 'تمت الإضافة',
        description: 'تم حفظ فئة المصروفات بنجاح',
      });
      setExpCatModal({
        open: false,
        editing: null,
        nameAr: '',
        nameEn: '',
        sortOrder: '0',
      });
      await loadAll();
    } catch (err: any) {
      toast({
        title: 'خطأ',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  // Price List submit
  const handleSavePriceList = async () => {
    if (!priceListModal.nameAr.trim() || !priceListModal.nameEn.trim()) {
      toast({
        title: 'بيانات ناقصة',
        description: 'يرجى إدخال الاسم بالعربية والإنجليزية',
        variant: 'destructive',
      });
      return;
    }
    setSaving(true);
    try {
      const isEdit = !!priceListModal.editing;
      const url = isEdit
        ? `/api/price-lists/${priceListModal.editing!.id}`
        : '/api/price-lists';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nameAr: priceListModal.nameAr,
          nameEn: priceListModal.nameEn,
          type: priceListModal.type,
          isDefault: priceListModal.isDefault,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'فشل حفظ قائمة الأسعار');
      }
      toast({
        title: isEdit ? 'تم التحديث' : 'تمت الإضافة',
        description: 'تم حفظ قائمة الأسعار بنجاح',
      });
      setPriceListModal({
        open: false,
        editing: null,
        nameAr: '',
        nameEn: '',
        type: 'WHOLESALE',
        isDefault: false,
      });
      await loadAll();
    } catch (err: any) {
      toast({
        title: 'خطأ',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteDialog) return;
    setSaving(true);
    try {
      const res = await fetch(deleteDialog.url, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'فشل الحذف');
      }
      toast({ title: 'تم الحذف بنجاح' });
      deleteDialog.onSuccess();
      setDeleteDialog(null);
    } catch (err: any) {
      toast({
        title: 'خطأ في الحذف',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    {
      key: 'company',
      label: 'معلومات الشركة',
      icon: <Building2 className="h-4 w-4" />,
    },
    {
      key: 'financial',
      label: 'الإعدادات المالية',
      icon: <Coins className="h-4 w-4" />,
    },
    {
      key: 'warehouses',
      label: 'المستودعات',
      icon: <WarehouseIcon className="h-4 w-4" />,
    },
    {
      key: 'users',
      label: 'المستخدمون',
      icon: <UsersIcon className="h-4 w-4" />,
    },
    {
      key: 'expenseCategories',
      label: 'فئات المصروفات',
      icon: <Receipt className="h-4 w-4" />,
    },
    {
      key: 'priceLists',
      label: 'قوائم الأسعار',
      icon: <Tag className="h-4 w-4" />,
    },
  ];

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            الإعدادات والصلاحيات
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            تخصيص بيانات الشركة، الإعدادات المالية، المستودعات، والمستخدمين
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ml-2 ${loading ? 'animate-spin' : ''}`} />
          تحديث
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              activeTab === tab.key
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-gray-100 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Company Info Tab */}
          {activeTab === 'company' && (
            <div className="bg-white rounded-2xl border p-6 space-y-5 max-w-3xl">
              <h2 className="text-lg font-semibold">بيانات الشركة الأساسية</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>اسم الشركة (بالعربية)</Label>
                  <Input
                    value={settings.companyNameAr || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, companyNameAr: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>اسم الشركة (بالإنجليزية)</Label>
                  <Input
                    value={settings.companyNameEn || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, companyNameEn: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>رقم الهاتف</Label>
                  <Input
                    value={settings.companyPhone || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, companyPhone: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>الرقم الضريبي</Label>
                  <Input
                    value={settings.companyTaxNumber || ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        companyTaxNumber: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>العنوان</Label>
                  <Input
                    value={settings.companyAddress || ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        companyAddress: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>رابط الشعار (Logo URL)</Label>
                  <Input
                    value={settings.companyLogoUrl || ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        companyLogoUrl: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>ملاحظات الفواتير</Label>
                  <Input
                    value={settings.companyNotes || ''}
                    onChange={(e) =>
                      setSettings({ ...settings, companyNotes: e.target.value })
                    }
                  />
                </div>
              </div>
              <Button
                onClick={() =>
                  saveSettingsKeys([
                    'companyNameAr',
                    'companyNameEn',
                    'companyPhone',
                    'companyTaxNumber',
                    'companyAddress',
                    'companyLogoUrl',
                    'companyNotes',
                  ])
                }
                disabled={saving}
              >
                <Save className="h-4 w-4 ml-2" />
                حفظ بيانات الشركة
              </Button>
            </div>
          )}

          {/* Financial Settings Tab */}
          {activeTab === 'financial' && (
            <div className="bg-white rounded-2xl border p-6 space-y-5 max-w-2xl">
              <h2 className="text-lg font-semibold">الإعدادات المالية والضرائب</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>العملة الافتراضية</Label>
                  <select
                    value={settings.defaultCurrency || 'EGP'}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        defaultCurrency: e.target.value,
                      })
                    }
                    className="w-full border rounded-md px-3 py-2 text-sm"
                  >
                    <option value="EGP">جنيه مصري (EGP)</option>
                    <option value="USD">دولار أمريكي (USD)</option>
                    <option value="EUR">يورو (EUR)</option>
                    <option value="SAR">ريال سعودي (SAR)</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>نسبة ضريبة القيمة المضافة (%)</Label>
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    value={settings.vatRate || '14'}
                    onChange={(e) =>
                      setSettings({ ...settings, vatRate: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label>مدة السداد الافتراضية (بالأيام)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={settings.defaultPaymentTermsDays || '30'}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        defaultPaymentTermsDays: e.target.value,
                      })
                    }
                  />
                </div>
              </div>
              <Button
                onClick={() =>
                  saveSettingsKeys([
                    'defaultCurrency',
                    'vatRate',
                    'defaultPaymentTermsDays',
                  ])
                }
                disabled={saving}
              >
                <Save className="h-4 w-4 ml-2" />
                حفظ الإعدادات المالية
              </Button>
            </div>
          )}

          {/* Warehouses Tab */}
          {activeTab === 'warehouses' && (
            <div className="bg-white rounded-2xl border p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">إدارة المستودعات</h2>
                <Button
                  onClick={() =>
                    setWarehouseModal({
                      open: true,
                      editing: null,
                      nameAr: '',
                      nameEn: '',
                      location: '',
                    })
                  }
                >
                  <Plus className="h-4 w-4 ml-2" />
                  إضافة مستودع
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b text-gray-500">
                    <tr>
                      <th className="py-2 text-right">الاسم بالعربية</th>
                      <th className="py-2 text-right">الاسم بالإنجليزية</th>
                      <th className="py-2 text-right">الموقع</th>
                      <th className="py-2 text-center">الأصناف</th>
                      <th className="py-2 text-left">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {warehouses.map((w) => (
                      <tr key={w.id} className="border-b last:border-0">
                        <td className="py-3 font-medium">{w.nameAr}</td>
                        <td className="py-3 text-gray-600">{w.nameEn}</td>
                        <td className="py-3 text-gray-500">
                          {w.location || '—'}
                        </td>
                        <td className="py-3 text-center">
                          {w._count?.productWarehouses ?? 0}
                        </td>
                        <td className="py-3 text-left flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setWarehouseModal({
                                open: true,
                                editing: w,
                                nameAr: w.nameAr,
                                nameEn: w.nameEn,
                                location: w.location || '',
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() =>
                              setDeleteDialog({
                                open: true,
                                title: `حذف مستودع "${w.nameAr}"؟`,
                                url: `/api/warehouses/${w.id}`,
                                onSuccess: loadAll,
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Users Tab */}
          {activeTab === 'users' && (
            <div className="bg-white rounded-2xl border p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">إدارة المستخدمين</h2>
                <Button
                  onClick={() =>
                    setUserModal({
                      open: true,
                      editing: null,
                      name: '',
                      email: '',
                      password: '',
                      role: 'SALES_REP',
                      isActive: true,
                    })
                  }
                >
                  <Plus className="h-4 w-4 ml-2" />
                  إضافة مستخدم
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b text-gray-500">
                    <tr>
                      <th className="py-2 text-right">الاسم</th>
                      <th className="py-2 text-right">البريد الإلكتروني</th>
                      <th className="py-2 text-right">الصلاحية</th>
                      <th className="py-2 text-center">الحالة</th>
                      <th className="py-2 text-left">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id} className="border-b last:border-0">
                        <td className="py-3 font-medium">{u.name}</td>
                        <td className="py-3 text-gray-600">{u.email}</td>
                        <td className="py-3">
                          <Badge variant="secondary">
                            {ROLE_LABELS[u.role] || u.role}
                          </Badge>
                        </td>
                        <td className="py-3 text-center">
                          <Badge
                            variant={u.isActive ? 'default' : 'destructive'}
                          >
                            {u.isActive ? 'نشط' : 'معطل'}
                          </Badge>
                        </td>
                        <td className="py-3 text-left flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setUserModal({
                                open: true,
                                editing: u,
                                name: u.name,
                                email: u.email,
                                password: '',
                                role: u.role,
                                isActive: u.isActive,
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          {u.id !== currentUserId && (
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() =>
                                setDeleteDialog({
                                  open: true,
                                  title: `تعطيل المستخدم "${u.name}"؟`,
                                  url: `/api/users/${u.id}`,
                                  onSuccess: loadAll,
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Expense Categories Tab */}
          {activeTab === 'expenseCategories' && (
            <div className="bg-white rounded-2xl border p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">فئات المصروفات</h2>
                <Button
                  onClick={() =>
                    setExpCatModal({
                      open: true,
                      editing: null,
                      nameAr: '',
                      nameEn: '',
                      sortOrder: '0',
                    })
                  }
                >
                  <Plus className="h-4 w-4 ml-2" />
                  إضافة فئة مصروفات
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b text-gray-500">
                    <tr>
                      <th className="py-2 text-right">الاسم بالعربية</th>
                      <th className="py-2 text-right">الاسم بالإنجليزية</th>
                      <th className="py-2 text-center">الترتيب</th>
                      <th className="py-2 text-center">عدد الحركات</th>
                      <th className="py-2 text-left">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenseCategories.map((c) => (
                      <tr key={c.id} className="border-b last:border-0">
                        <td className="py-3 font-medium">{c.nameAr}</td>
                        <td className="py-3 text-gray-600">{c.nameEn}</td>
                        <td className="py-3 text-center">{c.sortOrder}</td>
                        <td className="py-3 text-center">
                          {c._count?.expenses ?? 0}
                        </td>
                        <td className="py-3 text-left flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setExpCatModal({
                                open: true,
                                editing: c,
                                nameAr: c.nameAr,
                                nameEn: c.nameEn,
                                sortOrder: String(c.sortOrder),
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() =>
                              setDeleteDialog({
                                open: true,
                                title: `حذف فئة "${c.nameAr}"؟`,
                                url: `/api/expenses/categories/${c.id}`,
                                onSuccess: loadAll,
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Price Lists Tab */}
          {activeTab === 'priceLists' && (
            <div className="bg-white rounded-2xl border p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">قوائم الأسعار</h2>
                <Button
                  onClick={() =>
                    setPriceListModal({
                      open: true,
                      editing: null,
                      nameAr: '',
                      nameEn: '',
                      type: 'WHOLESALE',
                      isDefault: false,
                    })
                  }
                >
                  <Plus className="h-4 w-4 ml-2" />
                  إضافة قائمة أسعار
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b text-gray-500">
                    <tr>
                      <th className="py-2 text-right">الاسم بالعربية</th>
                      <th className="py-2 text-right">الاسم بالإنجليزية</th>
                      <th className="py-2 text-right">النوع</th>
                      <th className="py-2 text-center">افتراضي</th>
                      <th className="py-2 text-center">العملاء</th>
                      <th className="py-2 text-left">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priceLists.map((pl) => (
                      <tr key={pl.id} className="border-b last:border-0">
                        <td className="py-3 font-medium">{pl.nameAr}</td>
                        <td className="py-3 text-gray-600">{pl.nameEn}</td>
                        <td className="py-3">
                          {PRICE_LIST_TYPES[pl.type] || pl.type}
                        </td>
                        <td className="py-3 text-center">
                          {pl.isDefault ? (
                            <Badge>افتراضي</Badge>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-3 text-center">
                          {pl._count?.customers ?? 0}
                        </td>
                        <td className="py-3 text-left flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setPriceListModal({
                                open: true,
                                editing: pl,
                                nameAr: pl.nameAr,
                                nameEn: pl.nameEn,
                                type: pl.type,
                                isDefault: pl.isDefault,
                              })
                            }
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() =>
                              setDeleteDialog({
                                open: true,
                                title: `حذف قائمة الأسعار "${pl.nameAr}"؟`,
                                url: `/api/price-lists/${pl.id}`,
                                onSuccess: loadAll,
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Warehouse Modal */}
      <Dialog
        open={warehouseModal.open}
        onOpenChange={(open) =>
          setWarehouseModal((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {warehouseModal.editing ? 'تعديل مستودع' : 'إضافة مستودع جديد'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>الاسم بالعربية</Label>
              <Input
                value={warehouseModal.nameAr}
                onChange={(e) =>
                  setWarehouseModal({
                    ...warehouseModal,
                    nameAr: e.target.value,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>الاسم بالإنجليزية</Label>
              <Input
                value={warehouseModal.nameEn}
                onChange={(e) =>
                  setWarehouseModal({
                    ...warehouseModal,
                    nameEn: e.target.value,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>الموقع</Label>
              <Input
                value={warehouseModal.location}
                onChange={(e) =>
                  setWarehouseModal({
                    ...warehouseModal,
                    location: e.target.value,
                  })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSaveWarehouse} disabled={saving}>
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* User Modal */}
      <Dialog
        open={userModal.open}
        onOpenChange={(open) => setUserModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {userModal.editing ? 'تعديل مستخدم' : 'إضافة مستخدم جديد'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>الاسم</Label>
              <Input
                value={userModal.name}
                onChange={(e) =>
                  setUserModal({ ...userModal, name: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>البريد الإلكتروني</Label>
              <Input
                type="email"
                value={userModal.email}
                onChange={(e) =>
                  setUserModal({ ...userModal, email: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>
                كلمة المرور {userModal.editing ? '(اتركها فارغة للإبقاء)' : ''}
              </Label>
              <Input
                type="password"
                value={userModal.password}
                onChange={(e) =>
                  setUserModal({ ...userModal, password: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>الصلاحية</Label>
              <select
                value={userModal.role}
                onChange={(e) =>
                  setUserModal({ ...userModal, role: e.target.value })
                }
                disabled={userModal.editing?.id === currentUserId}
                className="w-full border rounded-md px-3 py-2 text-sm"
              >
                {Object.entries(ROLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSaveUser} disabled={saving}>
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Expense Category Modal */}
      <Dialog
        open={expCatModal.open}
        onOpenChange={(open) => setExpCatModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {expCatModal.editing ? 'تعديل فئة مصروفات' : 'إضافة فئة مصروفات'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>الاسم بالعربية</Label>
              <Input
                value={expCatModal.nameAr}
                onChange={(e) =>
                  setExpCatModal({ ...expCatModal, nameAr: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>الاسم بالإنجليزية</Label>
              <Input
                value={expCatModal.nameEn}
                onChange={(e) =>
                  setExpCatModal({ ...expCatModal, nameEn: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>الترتيب</Label>
              <Input
                type="number"
                value={expCatModal.sortOrder}
                onChange={(e) =>
                  setExpCatModal({ ...expCatModal, sortOrder: e.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSaveExpCat} disabled={saving}>
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Price List Modal */}
      <Dialog
        open={priceListModal.open}
        onOpenChange={(open) =>
          setPriceListModal((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {priceListModal.editing
                ? 'تعديل قائمة أسعار'
                : 'إضافة قائمة أسعار'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>الاسم بالعربية</Label>
              <Input
                value={priceListModal.nameAr}
                onChange={(e) =>
                  setPriceListModal({
                    ...priceListModal,
                    nameAr: e.target.value,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>الاسم بالإنجليزية</Label>
              <Input
                value={priceListModal.nameEn}
                onChange={(e) =>
                  setPriceListModal({
                    ...priceListModal,
                    nameEn: e.target.value,
                  })
                }
              />
            </div>
            <div className="space-y-2">
              <Label>النوع</Label>
              <select
                value={priceListModal.type}
                onChange={(e) =>
                  setPriceListModal({ ...priceListModal, type: e.target.value })
                }
                className="w-full border rounded-md px-3 py-2 text-sm"
              >
                {Object.entries(PRICE_LIST_TYPES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={priceListModal.isDefault}
                onChange={(e) =>
                  setPriceListModal({
                    ...priceListModal,
                    isDefault: e.target.checked,
                  })
                }
              />
              تعيين كقائمة افتراضية
            </label>
          </div>
          <DialogFooter>
            <Button onClick={handleSavePriceList} disabled={saving}>
              حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!deleteDialog?.open}
        onOpenChange={(open) => !open && setDeleteDialog(null)}
      >
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تأكيد الحذف</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600">{deleteDialog?.title}</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteDialog(null)}>
              إلغاء
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={saving}
            >
              تأكيد الحذف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
