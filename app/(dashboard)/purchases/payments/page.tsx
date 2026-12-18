'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  Plus,
  Search,
  ArrowUpRight,
  ArrowDownRight,
  Building2,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Wallet,
  Trash2,
  FileText,
} from 'lucide-react';
import { useI18n } from '@/lib/i18n/context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

export default function SupplierPaymentsPage() {
  const { locale, isRTL } = useI18n();
  const { toast } = useToast();

  const [baseCurrency, setBaseCurrency] = useState<string>('EGP');
  const [payments, setPayments] = useState<any[]>([]);
  const [openPOs, setOpenPOs] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [summary, setSummary] = useState({
    totalPaidBase: 0,
    totalRealizedGainLoss: 0,
    foreignPaymentsCount: 0,
    totalOpenPayablesBase: 0,
  });

  // Optional spot rates per currency for live Unrealized FX Gain/Loss calculation
  const [spotRates, setSpotRates] = useState<Record<string, string>>({});

  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState<string>('ALL');

  // Modal State
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    supplierId: '',
    poId: '',
    paymentDate: new Date().toISOString().split('T')[0],
    amount: '',
    currency: 'USD',
    exchangeRate: '',
    poSettlementRate: '',
    paymentMethod: 'BANK_TRANSFER',
    accountId: '',
    reference: '',
    notes: '',
  });

  const fetchPayments = useCallback(async (overrideBase?: string) => {
    try {
      setIsLoading(true);
      const qs = overrideBase ? `?baseCurrency=${encodeURIComponent(overrideBase)}` : '';
      const res = await fetch(`/api/purchases/payments${qs}`);
      const json = await res.json();
      if (json.success) {
        setPayments(json.data || []);
        setOpenPOs(json.openPOs || []);
        if (json.baseCurrency && !overrideBase) {
          setBaseCurrency(json.baseCurrency);
        }
        if (json.summary) setSummary(json.summary);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchSuppliers = async () => {
    try {
      const res = await fetch('/api/suppliers');
      const json = await res.json();
      if (json.success) setSuppliers(json.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchAccounts = async () => {
    try {
      const res = await fetch('/api/accounts');
      const json = await res.json();
      if (json.success) {
        setAccounts(json.data || []);
        if (json.data?.length > 0) {
          const def = json.data.find((a: any) => a.isDefault) || json.data[0];
          setFormData((prev) => ({ ...prev, accountId: prev.accountId || def.id }));
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchPayments();
    fetchSuppliers();
    fetchAccounts();
  }, [fetchPayments]);

  const handleBaseCurrencyChange = (nextBase: string) => {
    setBaseCurrency(nextBase);
    fetchPayments(nextBase);
  };

  const handleSupplierChange = (supId: string) => {
    const sup = suppliers.find((s) => s.id === supId);
    const nextCurr = sup?.defaultCurrency || 'USD';
    setFormData((prev) => ({
      ...prev,
      supplierId: supId,
      currency: nextCurr,
      exchangeRate: nextCurr === baseCurrency ? '1' : '',
      poSettlementRate: '',
      poId: '',
    }));
  };

  const handlePOChange = (poId: string) => {
    const po = openPOs.find((p) => p.id === poId);
    if (!po) {
      setFormData((prev) => ({ ...prev, poId: '', poSettlementRate: '' }));
      return;
    }
    setFormData((prev) => ({
      ...prev,
      poId,
      currency: po.currency || prev.currency,
      exchangeRate: po.currency === baseCurrency ? '1' : String(po.exchangeRate),
      poSettlementRate: String(po.exchangeRate),
      amount: po.remainingForeign > 0 ? String(po.remainingForeign) : prev.amount,
    }));
  };

  const handleCurrencyChange = (curr: string) => {
    setFormData((prev) => ({
      ...prev,
      currency: curr,
      exchangeRate: curr === baseCurrency ? '1' : prev.exchangeRate === '1' ? '' : prev.exchangeRate,
    }));
  };

  const selectedPO = openPOs.find((p) => p.id === formData.poId);
  const enteredAmount = parseFloat(formData.amount) || 0;
  const enteredRate =
    formData.currency === baseCurrency ? 1 : parseFloat(formData.exchangeRate) || 0;
  const calculatedBase = enteredAmount * enteredRate;

  // Projected FX Gain/Loss
  let projectedGainLoss = 0;
  if (selectedPO && enteredAmount > 0 && enteredRate > 0) {
    const poRate = Number(selectedPO.exchangeRate);
    if (formData.currency === selectedPO.currency) {
      projectedGainLoss = (poRate - enteredRate) * enteredAmount;
    } else {
      const settleRate = parseFloat(formData.poSettlementRate) || poRate;
      const settledPoForeign = settleRate > 0 ? calculatedBase / settleRate : 0;
      projectedGainLoss = (poRate - settleRate) * settledPoForeign;
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.supplierId || !formData.amount || !formData.accountId || enteredRate <= 0) {
      toast({
        title: isRTL ? 'بيانات ناقصة' : 'Missing Information',
        description: isRTL
          ? 'يرجى تحديد المورد والمبلغ وسعر الصرف الصحيح والحساب المالي'
          : 'Please specify supplier, amount, valid exchange rate, and account',
        variant: 'destructive',
      });
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch('/api/purchases/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          baseCurrency,
          amount: enteredAmount,
          exchangeRate: enteredRate,
          poSettlementRate: formData.poSettlementRate
            ? parseFloat(formData.poSettlementRate)
            : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save payment');
      }

      toast({
        title: isRTL ? 'تم التسجيل بنجاح' : 'Payment Recorded',
        description: isRTL
          ? `تم قيد سداد بقيمة ${formatCurrency(enteredAmount, formData.currency)} بنجاح`
          : `Payment of ${formatCurrency(enteredAmount, formData.currency)} recorded`,
      });

      setIsDialogOpen(false);
      setFormData({
        supplierId: '',
        poId: '',
        paymentDate: new Date().toISOString().split('T')[0],
        amount: '',
        currency: 'USD',
        exchangeRate: '',
        poSettlementRate: '',
        paymentMethod: 'BANK_TRANSFER',
        accountId: accounts[0]?.id || '',
        reference: '',
        notes: '',
      });
      fetchPayments(baseCurrency);
      fetchAccounts();
    } catch (err: any) {
      toast({
        title: isRTL ? 'خطأ' : 'Error',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    try {
      const res = await fetch(`/api/purchases/payments/${paymentId}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to reverse payment');
      }
      toast({ title: isRTL ? 'تم إلغاء وعكس الدفعة' : 'Payment Reversed' });
      fetchPayments(baseCurrency);
      fetchAccounts();
    } catch (err: any) {
      toast({
        title: isRTL ? 'خطأ' : 'Error',
        description: err.message,
        variant: 'destructive',
      });
    }
  };

  const filteredPayments = payments.filter((p) => {
    const matchesSearch =
      !searchQuery ||
      p.supplier?.nameAr?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.supplier?.nameEn?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.reference?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.purchaseOrder?.poNumber?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCurrency = selectedCurrency === 'ALL' || p.currency === selectedCurrency;
    return matchesSearch && matchesCurrency;
  });

  const totalPaidBase = filteredPayments.reduce((acc, p) => acc + (p.amountEGP || 0), 0);
  const totalRealizedGainLoss = filteredPayments.reduce(
    (acc, p) => acc + (p.exchangeGainLoss || 0),
    0
  );

  // Unrealized FX Gain/Loss across open foreign-currency POs
  const openForeignPOs = openPOs.filter((po) => po.remainingForeign > 0);
  const foreignCurrenciesInOpenPOs = Array.from(
    new Set(openForeignPOs.map((po) => po.currency).filter((c) => c !== baseCurrency))
  );

  const totalUnrealizedGainLoss = openForeignPOs.reduce((sum, po) => {
    if (po.currency === baseCurrency) return sum;
    const spot = parseFloat(spotRates[po.currency] || '');
    if (!spot || spot <= 0) return sum;
    return sum + (po.exchangeRate - spot) * po.remainingForeign;
  }, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <DollarSign className="w-6 h-6 text-primary" />
            {isRTL ? 'سداد الموردين وفروق العملة' : 'Supplier Payments & FX'}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {isRTL
              ? 'متابعة أرصدة أوامر الشراء، السداد الجزئي والكلي، وفروق العملة المحققة وغير المحققة'
              : 'Track PO balances, partial/full settlements, realized & unrealized FX gain/loss'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">
              {isRTL ? 'عملة التقرير:' : 'Base Currency:'}
            </span>
            <select
              value={baseCurrency}
              onChange={(e) => handleBaseCurrencyChange(e.target.value)}
              className="h-9 px-2.5 text-xs rounded-md border border-input bg-background"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <Button onClick={() => setIsDialogOpen(true)} className="gap-2">
            <Plus className="w-4 h-4" />
            {isRTL ? 'تسجيل سداد جديد' : 'Record Payment'}
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {isRTL ? `إجمالي المدفوعات (${baseCurrency})` : `Total Paid (${baseCurrency})`}
              </p>
              <h3 className="text-xl font-bold mt-1">
                {formatCurrency(totalPaidBase, baseCurrency)}
              </h3>
            </div>
            <div className="p-3 bg-blue-100 dark:bg-blue-950/60 rounded-xl text-blue-600">
              <Wallet className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {isRTL ? 'فروق العملة المحققة' : 'Realized FX Gain/Loss'}
              </p>
              <div className="flex items-center gap-2 mt-1">
                <h3
                  className={`text-xl font-bold ${
                    totalRealizedGainLoss >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {totalRealizedGainLoss >= 0 ? '+' : ''}
                  {formatCurrency(totalRealizedGainLoss, baseCurrency)}
                </h3>
              </div>
            </div>
            <div
              className={`p-3 rounded-xl ${
                totalRealizedGainLoss >= 0
                  ? 'bg-emerald-100 text-emerald-600'
                  : 'bg-rose-100 text-rose-600'
              }`}
            >
              {totalRealizedGainLoss >= 0 ? (
                <TrendingUp className="w-5 h-5" />
              ) : (
                <TrendingDown className="w-5 h-5" />
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {isRTL ? 'أرصدة الموردين المفتوحة' : 'Open PO Payables'}
              </p>
              <h3 className="text-xl font-bold mt-1">
                {formatCurrency(summary.totalOpenPayablesBase, baseCurrency)}
              </h3>
            </div>
            <div className="p-3 bg-amber-100 dark:bg-amber-950/60 rounded-xl text-amber-600">
              <FileText className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {isRTL ? 'فروق العملة غير المحققة' : 'Unrealized FX Gain/Loss'}
              </p>
              <h3
                className={`text-xl font-bold mt-1 ${
                  totalUnrealizedGainLoss >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {totalUnrealizedGainLoss >= 0 ? '+' : ''}
                {formatCurrency(totalUnrealizedGainLoss, baseCurrency)}
              </h3>
            </div>
            <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl text-slate-600">
              <DollarSign className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Open POs & Unrealized FX Revaluation */}
      {openForeignPOs.length > 0 && (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <CardTitle className="text-base">
              {isRTL
                ? 'أوامر الشراء المفتوحة وإعادة التقييم (Unrealized FX)'
                : 'Open Purchase Orders & Unrealized FX Revaluation'}
            </CardTitle>
            {foreignCurrenciesInOpenPOs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {foreignCurrenciesInOpenPOs.map((curr) => (
                  <div key={curr} className="flex items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">
                      {isRTL ? `سعر ${curr} الحالي:` : `Spot ${curr}:`}
                    </span>
                    <Input
                      type="number"
                      step="0.0001"
                      placeholder={baseCurrency}
                      value={spotRates[curr] || ''}
                      onChange={(e) =>
                        setSpotRates((prev) => ({ ...prev, [curr]: e.target.value }))
                      }
                      className="w-24 h-8 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 dark:bg-slate-900/50">
                  <TableHead>{isRTL ? 'أمر الشراء' : 'PO #'}</TableHead>
                  <TableHead>{isRTL ? 'المورد' : 'Supplier'}</TableHead>
                  <TableHead>{isRTL ? 'إجمالي الطلب' : 'PO Total'}</TableHead>
                  <TableHead>{isRTL ? 'المدفوع' : 'Paid'}</TableHead>
                  <TableHead>{isRTL ? 'المتبقي' : 'Balance Due'}</TableHead>
                  <TableHead>{isRTL ? 'سعر الطلب' : 'Booked Rate'}</TableHead>
                  <TableHead>{isRTL ? 'غير محقق' : 'Unrealized FX'}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {openForeignPOs.map((po) => {
                  const spot = parseFloat(spotRates[po.currency] || '');
                  const unrealized =
                    po.currency !== baseCurrency && spot > 0
                      ? (po.exchangeRate - spot) * po.remainingForeign
                      : 0;
                  return (
                    <TableRow key={po.id}>
                      <TableCell className="font-mono text-xs">
                        <Link href={`/purchases/${po.id}`} className="text-primary hover:underline">
                          {po.poNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">
                        {isRTL ? po.supplier?.nameAr : po.supplier?.nameEn}
                      </TableCell>
                      <TableCell className="text-xs font-medium">
                        {formatCurrency(po.subtotalForeign, po.currency)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatCurrency(po.paidForeign, po.currency)}
                      </TableCell>
                      <TableCell className="text-xs font-bold">
                        {formatCurrency(po.remainingForeign, po.currency)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        1 {po.currency} = {po.exchangeRate} {baseCurrency}
                      </TableCell>
                      <TableCell className="text-xs font-semibold">
                        {po.currency === baseCurrency || !spot ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <span className={unrealized >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                            {unrealized >= 0 ? '+' : ''}
                            {formatCurrency(unrealized, baseCurrency)}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Filter Bar */}
      <Card className="border-slate-200 dark:border-slate-800">
        <CardContent className="p-4 flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={
                isRTL
                  ? 'بحث باسم المورد، أمر الشراء، رقم الحوالة...'
                  : 'Search by supplier, PO, reference...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pr-9"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <select
              value={selectedCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value)}
              className="h-10 px-3 text-sm rounded-md border border-input bg-background"
            >
              <option value="ALL">{isRTL ? 'جميع العملات' : 'All Currencies'}</option>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <Button
              variant="outline"
              size="icon"
              onClick={() => fetchPayments(baseCurrency)}
              title={isRTL ? 'تحديث' : 'Refresh'}
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Payments Table */}
      <Card className="border-slate-200 dark:border-slate-800 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 dark:bg-slate-900/50">
              <TableHead>{isRTL ? 'التاريخ' : 'Date'}</TableHead>
              <TableHead>{isRTL ? 'المورد' : 'Supplier'}</TableHead>
              <TableHead>{isRTL ? 'أمر الشراء' : 'Linked PO'}</TableHead>
              <TableHead>{isRTL ? 'المبلغ المسدد' : 'Paid Amount'}</TableHead>
              <TableHead>{isRTL ? 'سعر الصرف' : 'Rate'}</TableHead>
              <TableHead>{isRTL ? `المعادل (${baseCurrency})` : `Base (${baseCurrency})`}</TableHead>
              <TableHead>{isRTL ? 'فرق العملة' : 'FX Gain/Loss'}</TableHead>
              <TableHead>{isRTL ? 'الحساب' : 'Account'}</TableHead>
              <TableHead>{isRTL ? 'إجراء' : 'Action'}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredPayments.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                  {isLoading
                    ? isRTL
                      ? 'جاري التحميل...'
                      : 'Loading...'
                    : isRTL
                    ? 'لا توجد مدفوعات مسجلة'
                    : 'No payments found'}
                </TableCell>
              </TableRow>
            ) : (
              filteredPayments.map((p) => {
                const gainLoss = Number(p.exchangeGainLoss || 0);
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(p.paymentDate).toLocaleDateString(
                        locale === 'ar' ? 'ar-EG' : 'en-US'
                      )}
                    </TableCell>
                    <TableCell className="font-medium">
                      <Link
                        href={`/suppliers/${p.supplierId}`}
                        className="hover:underline flex items-center gap-1"
                      >
                        <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
                        {isRTL ? p.supplier?.nameAr : p.supplier?.nameEn || p.supplier?.nameAr}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {p.purchaseOrder ? (
                        <Link
                          href={`/purchases/${p.poId}`}
                          className="text-xs font-mono text-primary hover:underline"
                        >
                          {p.purchaseOrder.poNumber}
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="font-bold">
                      {formatCurrency(p.amount, p.currency)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      1 {p.currency} = {p.exchangeRate} {baseCurrency}
                      {p.purchaseOrder?.exchangeRate && (
                        <div className="text-[10px] text-muted-foreground">
                          (PO: {p.purchaseOrder.exchangeRate})
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="font-semibold">
                      {formatCurrency(p.amountEGP, baseCurrency)}
                    </TableCell>
                    <TableCell>
                      {gainLoss === 0 ? (
                        <span className="text-xs text-muted-foreground">0.00</span>
                      ) : gainLoss > 0 ? (
                        <span className="text-xs font-semibold text-emerald-600 flex items-center gap-0.5">
                          <ArrowUpRight className="w-3 h-3" />+
                          {formatCurrency(gainLoss, baseCurrency)}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-rose-600 flex items-center gap-0.5">
                          <ArrowDownRight className="w-3 h-3" />
                          {formatCurrency(gainLoss, baseCurrency)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div>{isRTL ? p.account?.nameAr : p.account?.nameEn}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {p.reference || p.paymentMethod}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-rose-600 hover:text-rose-700"
                        onClick={() => handleDeletePayment(p.id)}
                        title={isRTL ? 'عكس وإلغاء الدفعة' : 'Reverse payment'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Record Payment Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-primary" />
              {isRTL ? 'تسجيل سداد مورد' : 'Record Supplier Payment'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 py-2">
            <div>
              <label className="text-xs font-semibold block mb-1">
                {isRTL ? 'المورد *' : 'Supplier *'}
              </label>
              <select
                required
                value={formData.supplierId}
                onChange={(e) => handleSupplierChange(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-md border border-input bg-background"
              >
                <option value="">{isRTL ? '-- اختر المورد --' : '-- Select Supplier --'}</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {isRTL ? s.nameAr : s.nameEn} ({s.country || ''}) - {s.defaultCurrency}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold block mb-1">
                {isRTL ? 'أمر الشراء المرتبط (اختياري)' : 'Linked Purchase Order (Optional)'}
              </label>
              <select
                value={formData.poId}
                onChange={(e) => handlePOChange(e.target.value)}
                className="w-full h-10 px-3 text-sm rounded-md border border-input bg-background"
              >
                <option value="">
                  {isRTL ? '-- دفعة عامة غير مرتبطة بأمر شراء --' : '-- General Payment --'}
                </option>
                {openPOs
                  .filter((po) => !formData.supplierId || po.supplierId === formData.supplierId)
                  .map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.poNumber} ({isRTL ? 'متبقي' : 'Due'}:{' '}
                      {formatCurrency(po.remainingForeign, po.currency)} @ {po.exchangeRate})
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? 'تاريخ السداد *' : 'Payment Date *'}
                </label>
                <Input
                  type="date"
                  required
                  value={formData.paymentDate}
                  onChange={(e) => setFormData({ ...formData, paymentDate: e.target.value })}
                />
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? 'عملة السداد *' : 'Payment Currency *'}
                </label>
                <select
                  value={formData.currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-md border border-input bg-background"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? `المبلغ (${formData.currency}) *` : `Amount (${formData.currency}) *`}
                </label>
                <Input
                  type="number"
                  step="0.01"
                  required
                  value={formData.amount}
                  onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                />
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? `سعر الصرف إلى ${baseCurrency} *` : `Rate to ${baseCurrency} *`}
                </label>
                <Input
                  type="number"
                  step="0.0001"
                  required
                  disabled={formData.currency === baseCurrency}
                  value={formData.currency === baseCurrency ? '1' : formData.exchangeRate}
                  onChange={(e) => setFormData({ ...formData, exchangeRate: e.target.value })}
                />
              </div>
            </div>

            {selectedPO && formData.currency !== selectedPO.currency && (
              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL
                    ? `سعر تسوية ${selectedPO.currency} مقابل ${baseCurrency} (لحساب فرق العملة)`
                    : `${selectedPO.currency} Settlement Rate to ${baseCurrency}`}
                </label>
                <Input
                  type="number"
                  step="0.0001"
                  placeholder={String(selectedPO.exchangeRate)}
                  value={formData.poSettlementRate}
                  onChange={(e) =>
                    setFormData({ ...formData, poSettlementRate: e.target.value })
                  }
                />
              </div>
            )}

            {enteredAmount > 0 && enteredRate > 0 && (
              <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg border space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {isRTL ? `المعادل (${baseCurrency}):` : `Equivalent (${baseCurrency}):`}
                  </span>
                  <span className="font-bold">{formatCurrency(calculatedBase, baseCurrency)}</span>
                </div>
                {selectedPO && (
                  <div className="flex justify-between items-center pt-1 border-t">
                    <span className="text-muted-foreground">
                      {isRTL ? 'فروق العملة الناتجة:' : 'Projected FX Result:'}
                    </span>
                    <span
                      className={`font-semibold ${
                        projectedGainLoss >= 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {projectedGainLoss >= 0 ? '+' : ''}
                      {formatCurrency(projectedGainLoss, baseCurrency)}{' '}
                      ({projectedGainLoss >= 0 ? (isRTL ? 'ربح' : 'Gain') : (isRTL ? 'خسارة' : 'Loss')})
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? 'الحساب المالي *' : 'Account *'}
                </label>
                <select
                  required
                  value={formData.accountId}
                  onChange={(e) => setFormData({ ...formData, accountId: e.target.value })}
                  className="w-full h-10 px-3 text-sm rounded-md border border-input bg-background"
                >
                  <option value="">{isRTL ? '-- اختر الحساب --' : '-- Select Account --'}</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {isRTL ? a.nameAr : a.nameEn} ({formatCurrency(a.currentBalance, a.currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? 'طريقة الدفع *' : 'Method *'}
                </label>
                <select
                  value={formData.paymentMethod}
                  onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value })}
                  className="w-full h-10 px-3 text-sm rounded-md border border-input bg-background"
                >
                  <option value="BANK_TRANSFER">{isRTL ? 'تحويل بنكي' : 'Bank Transfer'}</option>
                  <option value="CASH">{isRTL ? 'نقدي' : 'Cash'}</option>
                  <option value="CHEQUE">{isRTL ? 'شيك مصرفي' : 'Bank Cheque'}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? 'المرجع / السويفت' : 'Reference'}
                </label>
                <Input
                  value={formData.reference}
                  onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
                />
              </div>

              <div>
                <label className="text-xs font-semibold block mb-1">
                  {isRTL ? 'ملاحظات' : 'Notes'}
                </label>
                <Input
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)}>
                {isRTL ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? isRTL
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : isRTL
                  ? 'حفظ السداد'
                  : 'Save Payment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
