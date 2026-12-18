'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Plus,
  Pencil,
  Trash2,
  Wallet,
  ArrowDownLeft,
  Percent,
  AlertTriangle,
  RefreshCw,
  PieChart,
  CheckCircle2,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/utils';
import { useToast } from '@/components/ui/use-toast';

const CURRENCIES = ['EGP', 'USD', 'EUR', 'CNY', 'SAR'];

const STATUS_LABELS: Record<string, { ar: string; en: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  PENDING: { ar: 'قيد المراجعة', en: 'Pending', variant: 'outline' },
  APPROVED: { ar: 'معتمد', en: 'Approved', variant: 'secondary' },
  PAID: { ar: 'تم الصرف', en: 'Paid', variant: 'default' },
  CANCELLED: { ar: 'ملغي', en: 'Cancelled', variant: 'destructive' },
};

export default function ShareholdersPage() {
  const { locale, isRTL } = useI18n();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'shareholders' | 'ledger'>('shareholders');
  const [baseCurrency, setBaseCurrency] = useState('EGP');
  const [shareholders, setShareholders] = useState<any[]>([]);
  const [withdrawals, setWithdrawals] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [summary, setSummary] = useState({
    totalCapitalBase: 0,
    totalWithdrawalsBase: 0,
    totalRemainingBase: 0,
    totalOwnershipPct: 0,
    ownershipValid: true,
    activeCount: 0,
  });

  const [filterShareholderId, setFilterShareholderId] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Add/Edit Shareholder Modal
  const [shModal, setShModal] = useState<{
    open: boolean;
    editing: any | null;
    code: string;
    nameAr: string;
    nameEn: string;
    phone: string;
    email: string;
    nationalId: string;
    contributedCapital: string;
    currency: string;
    exchangeRate: string;
    ownershipPct: string;
    autoRecalculateOwnership: boolean;
    notes: string;
  }>({
    open: false,
    editing: null,
    code: '',
    nameAr: '',
    nameEn: '',
    phone: '',
    email: '',
    nationalId: '',
    contributedCapital: '',
    currency: 'EGP',
    exchangeRate: '1',
    ownershipPct: '0',
    autoRecalculateOwnership: true,
    notes: '',
  });

  // Record Withdrawal / Distribution Modal
  const [wModal, setWModal] = useState<{
    open: boolean;
    mode: 'SINGLE' | 'DISTRIBUTE_BY_OWNERSHIP';
    shareholderId: string;
    type: 'WITHDRAWAL' | 'DISTRIBUTION';
    transactionDate: string;
    amount: string;
    currency: string;
    exchangeRate: string;
    paymentMethod: string;
    accountId: string;
    status: string;
    reference: string;
    notes: string;
  }>({
    open: false,
    mode: 'SINGLE',
    shareholderId: '',
    type: 'WITHDRAWAL',
    transactionDate: new Date().toISOString().split('T')[0],
    amount: '',
    currency: 'EGP',
    exchangeRate: '1',
    paymentMethod: 'CASH',
    accountId: '',
    status: 'PAID',
    reference: '',
    notes: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [shRes, wRes, accRes] = await Promise.all([
        fetch('/api/shareholders'),
        fetch(
          `/api/shareholders/withdrawals${
            filterShareholderId !== 'ALL' ? `?shareholderId=${filterShareholderId}` : ''
          }`
        ),
        fetch('/api/accounts'),
      ]);
      const [shJson, wJson, accJson] = await Promise.all([
        shRes.json(),
        wRes.json(),
        accRes.json(),
      ]);

      if (shJson.success) {
        setShareholders(shJson.data || []);
        if (shJson.baseCurrency) setBaseCurrency(shJson.baseCurrency);
        if (shJson.summary) setSummary(shJson.summary);
      }
      if (wJson.success) setWithdrawals(wJson.data || []);
      if (accJson.success) {
        setAccounts(accJson.data || []);
        if (accJson.data?.length > 0) {
          const def = accJson.data.find((a: any) => a.isDefault) || accJson.data[0];
          setWModal((prev) => ({ ...prev, accountId: prev.accountId || def.id }));
        }
      }
    } catch (err: any) {
      toast({
        title: isRTL ? 'خطأ في التحميل' : 'Load Error',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [filterShareholderId, isRTL, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openAddShareholder = () => {
    setShModal({
      open: true,
      editing: null,
      code: '',
      nameAr: '',
      nameEn: '',
      phone: '',
      email: '',
      nationalId: '',
      contributedCapital: '',
      currency: baseCurrency,
      exchangeRate: '1',
      ownershipPct: '0',
      autoRecalculateOwnership: true,
      notes: '',
    });
  };

  const openEditShareholder = (sh: any) => {
    setShModal({
      open: true,
      editing: sh,
      code: sh.code,
      nameAr: sh.nameAr,
      nameEn: sh.nameEn,
      phone: sh.phone || '',
      email: sh.email || '',
      nationalId: sh.nationalId || '',
      contributedCapital: String(sh.contributedCapital),
      currency: sh.currency,
      exchangeRate: String(sh.exchangeRate),
      ownershipPct: String(sh.ownershipPct),
      autoRecalculateOwnership: false,
      notes: sh.notes || '',
    });
  };

  const handleSaveShareholder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shModal.nameAr.trim() || !shModal.nameEn.trim()) {
      toast({
        title: isRTL ? 'بيانات ناقصة' : 'Missing Data',
        description: isRTL ? 'يرجى إدخال الاسم بالعربية والإنجليزية' : 'Arabic and English names are required',
        variant: 'destructive',
      });
      return;
    }

    setSaving(true);
    try {
      const isEdit = !!shModal.editing;
      const url = isEdit ? `/api/shareholders/${shModal.editing.id}` : '/api/shareholders';
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: shModal.code || undefined,
          nameAr: shModal.nameAr,
          nameEn: shModal.nameEn,
          phone: shModal.phone,
          email: shModal.email,
          nationalId: shModal.nationalId,
          contributedCapital: parseFloat(shModal.contributedCapital || '0'),
          currency: shModal.currency,
          exchangeRate: shModal.currency === baseCurrency ? 1 : parseFloat(shModal.exchangeRate || '1'),
          ownershipPct: parseFloat(shModal.ownershipPct || '0'),
          autoRecalculateOwnership: !isEdit && shModal.autoRecalculateOwnership,
          notes: shModal.notes,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save shareholder');
      }

      toast({ title: isEdit ? (isRTL ? 'تم التحديث' : 'Updated') : (isRTL ? 'تمت إضافة الشريك' : 'Shareholder Added') });
      setShModal((prev) => ({ ...prev, open: false }));
      await loadAll();
    } catch (err: any) {
      toast({ title: isRTL ? 'خطأ' : 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleAutoRecalculate = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/shareholders', { method: 'PATCH' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to recalculate');
      toast({ title: isRTL ? 'تم إعادة توزيع النسب حسب رأس المال' : 'Ownership % Recalculated' });
      await loadAll();
    } catch (err: any) {
      toast({ title: isRTL ? 'خطأ' : 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteShareholder = async (id: string) => {
    try {
      const res = await fetch(`/api/shareholders/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to delete');
      toast({ title: isRTL ? 'تم حذف/تعطيل الشريك' : 'Shareholder Removed' });
      await loadAll();
    } catch (err: any) {
      toast({ title: isRTL ? 'خطأ' : 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const openWithdrawalModal = (mode: 'SINGLE' | 'DISTRIBUTE_BY_OWNERSHIP', shareholderId = '') => {
    setWModal({
      open: true,
      mode,
      shareholderId: shareholderId || shareholders[0]?.id || '',
      type: mode === 'DISTRIBUTE_BY_OWNERSHIP' ? 'DISTRIBUTION' : 'WITHDRAWAL',
      transactionDate: new Date().toISOString().split('T')[0],
      amount: '',
      currency: baseCurrency,
      exchangeRate: '1',
      paymentMethod: 'CASH',
      accountId: accounts[0]?.id || '',
      status: 'PAID',
      reference: '',
      notes: '',
    });
  };

  const handleSaveWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(wModal.amount || '0');
    const fx = wModal.currency === baseCurrency ? 1 : parseFloat(wModal.exchangeRate || '0');
    if (amt <= 0 || fx <= 0) {
      toast({
        title: isRTL ? 'بيانات غير صالحة' : 'Invalid Input',
        description: isRTL ? 'المبلغ وسعر الصرف يجب أن يكونا أكبر من صفر' : 'Amount and exchange rate must be > 0',
        variant: 'destructive',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/shareholders/withdrawals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: wModal.mode,
          shareholderId: wModal.mode === 'SINGLE' ? wModal.shareholderId : undefined,
          type: wModal.type,
          transactionDate: wModal.transactionDate,
          amount: amt,
          currency: wModal.currency,
          exchangeRate: fx,
          paymentMethod: wModal.paymentMethod,
          accountId: wModal.accountId || null,
          status: wModal.status,
          reference: wModal.reference,
          notes: wModal.notes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to record transaction');

      toast({
        title:
          wModal.mode === 'DISTRIBUTE_BY_OWNERSHIP'
            ? isRTL
              ? 'تم توزيع الأرباح على الشركاء'
              : 'Distribution Recorded'
            : isRTL
            ? 'تم تسجيل السحب بنجاح'
            : 'Withdrawal Recorded',
      });
      setWModal((prev) => ({ ...prev, open: false }));
      await loadAll();
    } catch (err: any) {
      toast({ title: isRTL ? 'خطأ' : 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateWithdrawalStatus = async (id: string, status: string) => {
    try {
      const res = await fetch(`/api/shareholders/withdrawals/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to update status');
      toast({ title: isRTL ? 'تم تحديث الحالة' : 'Status Updated' });
      await loadAll();
    } catch (err: any) {
      toast({ title: isRTL ? 'خطأ' : 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const handleDeleteWithdrawal = async (id: string) => {
    try {
      const res = await fetch(`/api/shareholders/withdrawals/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to delete');
      toast({ title: isRTL ? 'تم الحذف' : 'Deleted' });
      await loadAll();
    } catch (err: any) {
      toast({ title: isRTL ? 'خطأ' : 'Error', description: err.message, variant: 'destructive' });
    }
  };

  const distPreviewAmt = parseFloat(wModal.amount || '0');
  const distPreviewFx = wModal.currency === baseCurrency ? 1 : parseFloat(wModal.exchangeRate || '0');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Users className="w-6 h-6 text-primary" />
            {isRTL ? 'الشركاء ورأس المال والمسحوبات' : 'Shareholders, Capital & Withdrawals'}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {isRTL
              ? 'إدارة حصص الشركاء، نسب الملكية، سجل المسحوبات، وتوزيعات الأرباح'
              : 'Manage equity partners, ownership percentages, withdrawals ledger, and profit distributions'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={openAddShareholder} className="gap-1.5">
            <Plus className="w-4 h-4" />
            {isRTL ? 'إضافة شريك' : 'Add Shareholder'}
          </Button>
          <Button
            variant="outline"
            onClick={() => openWithdrawalModal('SINGLE')}
            disabled={shareholders.length === 0}
            className="gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {isRTL ? 'تسجيل سحب' : 'Record Withdrawal'}
          </Button>
          <Button
            variant="outline"
            onClick={() => openWithdrawalModal('DISTRIBUTE_BY_OWNERSHIP')}
            disabled={shareholders.length === 0}
            className="gap-1.5"
          >
            <PieChart className="w-4 h-4" />
            {isRTL ? 'توزيع حسب النسب' : 'Distribute by %'}
          </Button>
          <Button variant="ghost" size="icon" onClick={loadAll} title="Refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </div>

      {/* Ownership Validation Warning */}
      {!summary.ownershipValid && shareholders.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <span>
              {isRTL
                ? `تنبيه: إجمالي نسب الملكية الحالية ${summary.totalOwnershipPct}% (يجب أن يكون 100%).`
                : `Warning: Total ownership is ${summary.totalOwnershipPct}% (should equal 100%).`}
            </span>
          </div>
          <Button size="sm" variant="outline" onClick={handleAutoRecalculate} disabled={saving}>
            {isRTL ? 'توزيع النسب تلقائياً حسب رأس المال' : 'Auto-Calculate % by Capital'}
          </Button>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">
                {isRTL ? 'إجمالي رأس المال المدفوع' : 'Total Paid-in Capital'}
              </p>
              <h3 className="text-xl font-bold mt-1">
                {formatCurrency(summary.totalCapitalBase, baseCurrency)}
              </h3>
            </div>
            <div className="p-3 bg-blue-100 rounded-xl text-blue-600">
              <Wallet className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">
                {isRTL ? 'إجمالي المسحوبات والتوزيعات' : 'Total Withdrawals / Dist.'}
              </p>
              <h3 className="text-xl font-bold mt-1 text-rose-600">
                {formatCurrency(summary.totalWithdrawalsBase, baseCurrency)}
              </h3>
            </div>
            <div className="p-3 bg-rose-100 rounded-xl text-rose-600">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">
                {isRTL ? 'صافي الرصيد المتبقي' : 'Remaining Equity Balance'}
              </p>
              <h3 className="text-xl font-bold mt-1 text-emerald-600">
                {formatCurrency(summary.totalRemainingBase, baseCurrency)}
              </h3>
            </div>
            <div className="p-3 bg-emerald-100 rounded-xl text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">
                {isRTL ? 'مجموع نسب الملكية' : 'Total Ownership %'}
              </p>
              <h3
                className={`text-xl font-bold mt-1 ${
                  summary.ownershipValid ? 'text-emerald-600' : 'text-amber-600'
                }`}
              >
                {summary.totalOwnershipPct}%
              </h3>
            </div>
            <div className="p-3 bg-purple-100 rounded-xl text-purple-600">
              <Percent className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b pb-3">
        <button
          onClick={() => setActiveTab('shareholders')}
          className={`px-4 py-2 rounded-xl text-sm font-medium ${
            activeTab === 'shareholders'
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:text-foreground'
          }`}
        >
          {isRTL ? `الشركاء (${shareholders.length})` : `Shareholders (${shareholders.length})`}
        </button>
        <button
          onClick={() => setActiveTab('ledger')}
          className={`px-4 py-2 rounded-xl text-sm font-medium ${
            activeTab === 'ledger'
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground hover:text-foreground'
          }`}
        >
          {isRTL
            ? `سجل المسحوبات والتوزيعات (${withdrawals.length})`
            : `Withdrawals Ledger (${withdrawals.length})`}
        </button>
      </div>

      {/* Shareholders Table */}
      {activeTab === 'shareholders' && (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>{isRTL ? 'الكود' : 'Code'}</TableHead>
                <TableHead>{isRTL ? 'الشريك' : 'Shareholder'}</TableHead>
                <TableHead>{isRTL ? 'رأس المال المساهم' : 'Contributed Capital'}</TableHead>
                <TableHead>{isRTL ? 'نسبة الملكية' : 'Ownership %'}</TableHead>
                <TableHead>{isRTL ? 'المسحوبات / التوزيعات' : 'Withdrawals'}</TableHead>
                <TableHead>{isRTL ? 'الرصيد المتبقي' : 'Remaining'}</TableHead>
                <TableHead>{isRTL ? 'إجراءات' : 'Actions'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shareholders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-10 text-muted-foreground">
                    {loading
                      ? isRTL
                        ? 'جاري التحميل...'
                        : 'Loading...'
                      : isRTL
                      ? 'لا يوجد شركاء مسجلون بعد — اضغط "إضافة شريك" للبدء'
                      : 'No shareholders yet — click "Add Shareholder" to get started'}
                  </TableCell>
                </TableRow>
              ) : (
                shareholders.map((sh) => (
                  <TableRow key={sh.id}>
                    <TableCell className="font-mono text-xs">{sh.code}</TableCell>
                    <TableCell>
                      <div className="font-semibold">{isRTL ? sh.nameAr : sh.nameEn}</div>
                      {sh.phone && <div className="text-xs text-muted-foreground">{sh.phone}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">
                        {formatCurrency(sh.contributedBase, baseCurrency)}
                      </div>
                      {sh.currency !== baseCurrency && (
                        <div className="text-xs text-muted-foreground">
                          {formatCurrency(sh.contributedCapital, sh.currency)} @ {sh.exchangeRate}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{sh.ownershipPct.toFixed(2)}%</Badge>
                    </TableCell>
                    <TableCell className="text-rose-600 font-medium">
                      {formatCurrency(sh.totalOutBase, baseCurrency)}
                    </TableCell>
                    <TableCell
                      className={`font-bold ${
                        sh.remainingBalanceBase >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {formatCurrency(sh.remainingBalanceBase, baseCurrency)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openWithdrawalModal('SINGLE', sh.id)}
                          title={isRTL ? 'تسجيل سحب' : 'Record Withdrawal'}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditShareholder(sh)}
                          title={isRTL ? 'تعديل' : 'Edit'}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleDeleteShareholder(sh.id)}
                          title={isRTL ? 'حذف' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Withdrawals Ledger Table */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select
              value={filterShareholderId}
              onChange={(e) => setFilterShareholderId(e.target.value)}
              className="h-9 px-3 text-sm rounded-md border border-input bg-background"
            >
              <option value="ALL">{isRTL ? 'جميع الشركاء' : 'All Shareholders'}</option>
              {shareholders.map((s) => (
                <option key={s.id} value={s.id}>
                  {isRTL ? s.nameAr : s.nameEn}
                </option>
              ))}
            </select>
          </div>

          <Card className="overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>{isRTL ? 'التاريخ' : 'Date'}</TableHead>
                  <TableHead>{isRTL ? 'الشريك' : 'Shareholder'}</TableHead>
                  <TableHead>{isRTL ? 'النوع' : 'Type'}</TableHead>
                  <TableHead>{isRTL ? 'المبلغ' : 'Amount'}</TableHead>
                  <TableHead>{isRTL ? 'الطريقة / الحساب' : 'Method / Account'}</TableHead>
                  <TableHead>{isRTL ? 'الحالة' : 'Status'}</TableHead>
                  <TableHead>{isRTL ? 'ملاحظات' : 'Notes'}</TableHead>
                  <TableHead>{isRTL ? 'إجراء' : 'Action'}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {withdrawals.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-muted-foreground">
                      {isRTL ? 'لا توجد مسحوبات أو توزيعات مسجلة' : 'No withdrawals or distributions recorded'}
                    </TableCell>
                  </TableRow>
                ) : (
                  withdrawals.map((w) => {
                    const st = STATUS_LABELS[w.status] || STATUS_LABELS.PENDING;
                    return (
                      <TableRow key={w.id}>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {new Date(w.transactionDate).toLocaleDateString(
                            locale === 'ar' ? 'ar-EG' : 'en-US'
                          )}
                        </TableCell>
                        <TableCell className="font-medium">
                          {isRTL ? w.shareholder?.nameAr : w.shareholder?.nameEn}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {w.type === 'DISTRIBUTION'
                              ? isRTL
                                ? 'توزيع أرباح'
                                : 'Distribution'
                              : isRTL
                              ? 'سحب'
                              : 'Withdrawal'}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-bold">
                          {formatCurrency(w.amountBase, baseCurrency)}
                          {w.currency !== baseCurrency && (
                            <div className="text-[11px] text-muted-foreground font-normal">
                              {formatCurrency(w.amount, w.currency)} @ {w.exchangeRate}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{w.paymentMethod}</div>
                          <div className="text-muted-foreground">
                            {w.account ? (isRTL ? w.account.nameAr : w.account.nameEn) : '—'}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={st.variant}>{isRTL ? st.ar : st.en}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-[160px] truncate">
                          {w.notes || w.reference || '—'}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {w.status === 'PENDING' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleUpdateWithdrawalStatus(w.id, 'APPROVED')}
                              >
                                {isRTL ? 'اعتماد' : 'Approve'}
                              </Button>
                            )}
                            {w.status === 'APPROVED' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleUpdateWithdrawalStatus(w.id, 'PAID')}
                              >
                                {isRTL ? 'صرف' : 'Mark Paid'}
                              </Button>
                            )}
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-rose-600"
                              onClick={() => handleDeleteWithdrawal(w.id)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </Card>
        </div>
      )}

      {/* Add / Edit Shareholder Modal */}
      <Dialog open={shModal.open} onOpenChange={(open) => setShModal((p) => ({ ...p, open }))}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {shModal.editing
                ? isRTL
                  ? 'تعديل بيانات الشريك'
                  : 'Edit Shareholder'
                : isRTL
                ? 'إضافة شريك جديد'
                : 'Add Shareholder'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveShareholder} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>{isRTL ? 'الاسم بالعربية *' : 'Arabic Name *'}</Label>
                <Input
                  required
                  value={shModal.nameAr}
                  onChange={(e) => setShModal({ ...shModal, nameAr: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? 'الاسم بالإنجليزية *' : 'English Name *'}</Label>
                <Input
                  required
                  value={shModal.nameEn}
                  onChange={(e) => setShModal({ ...shModal, nameEn: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>{isRTL ? 'الهاتف' : 'Phone'}</Label>
                <Input
                  value={shModal.phone}
                  onChange={(e) => setShModal({ ...shModal, phone: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? 'الرقم القومي / الهوية' : 'National ID'}</Label>
                <Input
                  value={shModal.nationalId}
                  onChange={(e) => setShModal({ ...shModal, nationalId: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>{isRTL ? 'رأس المال المساهم *' : 'Contributed Capital *'}</Label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  value={shModal.contributedCapital}
                  onChange={(e) => setShModal({ ...shModal, contributedCapital: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? 'العملة' : 'Currency'}</Label>
                <select
                  value={shModal.currency}
                  onChange={(e) =>
                    setShModal({
                      ...shModal,
                      currency: e.target.value,
                      exchangeRate: e.target.value === baseCurrency ? '1' : shModal.exchangeRate,
                    })
                  }
                  className="w-full h-10 px-2 text-sm rounded-md border border-input bg-background"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? `سعر الصرف (${baseCurrency})` : `FX Rate (${baseCurrency})`}</Label>
                <Input
                  type="number"
                  step="0.0001"
                  disabled={shModal.currency === baseCurrency}
                  value={shModal.currency === baseCurrency ? '1' : shModal.exchangeRate}
                  onChange={(e) => setShModal({ ...shModal, exchangeRate: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="space-y-1">
                <Label>{isRTL ? 'نسبة الملكية (%)' : 'Ownership %'}</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  disabled={!shModal.editing && shModal.autoRecalculateOwnership}
                  value={shModal.ownershipPct}
                  onChange={(e) => setShModal({ ...shModal, ownershipPct: e.target.value })}
                />
              </div>
              {!shModal.editing && (
                <label className="flex items-center gap-2 text-xs pb-2">
                  <input
                    type="checkbox"
                    checked={shModal.autoRecalculateOwnership}
                    onChange={(e) =>
                      setShModal({ ...shModal, autoRecalculateOwnership: e.target.checked })
                    }
                  />
                  {isRTL ? 'حساب النسب تلقائياً حسب رأس المال' : 'Auto-calculate % from capital'}
                </label>
              )}
            </div>

            <div className="space-y-1">
              <Label>{isRTL ? 'ملاحظات' : 'Notes'}</Label>
              <Input
                value={shModal.notes}
                onChange={(e) => setShModal({ ...shModal, notes: e.target.value })}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShModal((p) => ({ ...p, open: false }))}>
                {isRTL ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (isRTL ? 'جاري الحفظ...' : 'Saving...') : (isRTL ? 'حفظ' : 'Save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Record Withdrawal / Distribution Modal */}
      <Dialog open={wModal.open} onOpenChange={(open) => setWModal((p) => ({ ...p, open }))}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {wModal.mode === 'DISTRIBUTE_BY_OWNERSHIP'
                ? isRTL
                  ? 'توزيع أرباح حسب نسب الملكية'
                  : 'Allocate Distribution by Ownership %'
                : isRTL
                ? 'تسجيل سحب / توزيع لشريك'
                : 'Record Shareholder Withdrawal'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveWithdrawal} className="space-y-4">
            {wModal.mode === 'SINGLE' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>{isRTL ? 'الشريك *' : 'Shareholder *'}</Label>
                  <select
                    required
                    value={wModal.shareholderId}
                    onChange={(e) => setWModal({ ...wModal, shareholderId: e.target.value })}
                    className="w-full h-10 px-2 text-sm rounded-md border border-input bg-background"
                  >
                    {shareholders.map((s) => (
                      <option key={s.id} value={s.id}>
                        {isRTL ? s.nameAr : s.nameEn} ({s.ownershipPct.toFixed(1)}%)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>{isRTL ? 'نوع الحركة' : 'Type'}</Label>
                  <select
                    value={wModal.type}
                    onChange={(e) =>
                      setWModal({ ...wModal, type: e.target.value as 'WITHDRAWAL' | 'DISTRIBUTION' })
                    }
                    className="w-full h-10 px-2 text-sm rounded-md border border-input bg-background"
                  >
                    <option value="WITHDRAWAL">{isRTL ? 'سحب شخصي' : 'Withdrawal'}</option>
                    <option value="DISTRIBUTION">{isRTL ? 'توزيع أرباح' : 'Distribution'}</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>{isRTL ? 'التاريخ *' : 'Date *'}</Label>
                <Input
                  type="date"
                  required
                  value={wModal.transactionDate}
                  onChange={(e) => setWModal({ ...wModal, transactionDate: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? 'المبلغ *' : 'Amount *'}</Label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  value={wModal.amount}
                  onChange={(e) => setWModal({ ...wModal, amount: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? 'العملة' : 'Currency'}</Label>
                <select
                  value={wModal.currency}
                  onChange={(e) =>
                    setWModal({
                      ...wModal,
                      currency: e.target.value,
                      exchangeRate: e.target.value === baseCurrency ? '1' : wModal.exchangeRate,
                    })
                  }
                  className="w-full h-10 px-2 text-sm rounded-md border border-input bg-background"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {wModal.currency !== baseCurrency && (
              <div className="space-y-1">
                <Label>{isRTL ? `سعر الصرف إلى ${baseCurrency}` : `FX Rate to ${baseCurrency}`}</Label>
                <Input
                  type="number"
                  step="0.0001"
                  required
                  value={wModal.exchangeRate}
                  onChange={(e) => setWModal({ ...wModal, exchangeRate: e.target.value })}
                />
              </div>
            )}

            {wModal.mode === 'DISTRIBUTE_BY_OWNERSHIP' && distPreviewAmt > 0 && distPreviewFx > 0 && (
              <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
                <div className="font-semibold mb-1">
                  {isRTL ? 'معاينة التوزيع حسب نسب الملكية:' : 'Allocation Preview:'}
                </div>
                {shareholders.map((s) => {
                  const share = (distPreviewAmt * s.ownershipPct) / 100;
                  return (
                    <div key={s.id} className="flex justify-between">
                      <span>
                        {isRTL ? s.nameAr : s.nameEn} ({s.ownershipPct.toFixed(2)}%)
                      </span>
                      <span className="font-semibold">
                        {formatCurrency(share * distPreviewFx, baseCurrency)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label>{isRTL ? 'الطريقة' : 'Method'}</Label>
                <select
                  value={wModal.paymentMethod}
                  onChange={(e) => setWModal({ ...wModal, paymentMethod: e.target.value })}
                  className="w-full h-10 px-2 text-sm rounded-md border border-input bg-background"
                >
                  <option value="CASH">{isRTL ? 'نقدي' : 'Cash'}</option>
                  <option value="BANK_TRANSFER">{isRTL ? 'تحويل بنكي' : 'Bank Transfer'}</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? 'الحساب (اختياري)' : 'Account (Opt.)'}</Label>
                <select
                  value={wModal.accountId}
                  onChange={(e) => setWModal({ ...wModal, accountId: e.target.value })}
                  className="w-full h-10 px-2 text-sm rounded-md border border-input bg-background"
                >
                  <option value="">{isRTL ? '-- بدون خصم --' : '-- None --'}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {isRTL ? a.nameAr : a.nameEn} ({formatCurrency(a.currentBalance, a.currency)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{isRTL ? 'الحالة' : 'Status'}</Label>
                <select
                  value={wModal.status}
                  onChange={(e) => setWModal({ ...wModal, status: e.target.value })}
                  className="w-full h-10 px-2 text-sm rounded-md border border-input bg-background"
                >
                  <option value="PENDING">{isRTL ? 'قيد المراجعة' : 'Pending'}</option>
                  <option value="APPROVED">{isRTL ? 'معتمد' : 'Approved'}</option>
                  <option value="PAID">{isRTL ? 'تم الصرف' : 'Paid'}</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label>{isRTL ? 'ملاحظات' : 'Notes'}</Label>
              <Input
                value={wModal.notes}
                onChange={(e) => setWModal({ ...wModal, notes: e.target.value })}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWModal((p) => ({ ...p, open: false }))}>
                {isRTL ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? (isRTL ? 'جاري الحفظ...' : 'Saving...') : (isRTL ? 'حفظ' : 'Save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
