'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { TrendingUp, Package, DollarSign, RefreshCw } from 'lucide-react';

interface SalesRow {
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  sku: string;
  productName: string;
  quantity: number;
  lineTotal: number;
  grossProfit: number;
}

interface InventoryRow {
  sku: string;
  nameAr: string;
  categoryName: string;
  totalQuantity: number;
  wac: number;
  totalValue: number;
  isDeadStock: string;
}

const fmt = (n: number) =>
  n.toLocaleString('ar-EG', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [salesSummary, setSalesSummary] = useState({
    totalSales: 0,
    totalGrossProfit: 0,
    totalDiscounts: 0,
  });
  const [salesChart, setSalesChart] = useState<
    { date: string; sales: number; profit: number }[]
  >([]);
  const [inventorySummary, setInventorySummary] = useState({
    totalValuation: 0,
    totalUnits: 0,
    deadStockCount: 0,
  });
  const [topInventory, setTopInventory] = useState<InventoryRow[]>([]);

  const loadAnalytics = useCallback(async (periodDays: number) => {
    setLoading(true);
    try {
      const to = new Date();
      const from = new Date();
      from.setDate(to.getDate() - periodDays);

      const fromStr = from.toISOString().split('T')[0];
      const toStr = to.toISOString().split('T')[0];

      const [salesRes, invRes] = await Promise.all([
        fetch(`/api/reports/sales?from=${fromStr}&to=${toStr}`),
        fetch('/api/reports/inventory'),
      ]);

      const [salesJson, invJson] = await Promise.all([
        salesRes.json(),
        invRes.json(),
      ]);

      if (salesJson.summary) {
        setSalesSummary({
          totalSales: Number(salesJson.summary.totalSales ?? 0),
          totalGrossProfit: Number(salesJson.summary.totalGrossProfit ?? 0),
          totalDiscounts: Number(salesJson.summary.totalDiscounts ?? 0),
        });
      }

      const rows: SalesRow[] = salesJson.rows || [];
      const byDate = new Map<string, { sales: number; profit: number }>();
      for (const r of rows) {
        const cur = byDate.get(r.invoiceDate) || { sales: 0, profit: 0 };
        cur.sales += Number(r.lineTotal || 0);
        cur.profit += Number(r.grossProfit || 0);
        byDate.set(r.invoiceDate, cur);
      }
      const chartData = Array.from(byDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, val]) => ({
          date: date.slice(5),
          sales: Math.round(val.sales),
          profit: Math.round(val.profit),
        }));
      setSalesChart(chartData);

      if (invJson.summary) {
        setInventorySummary({
          totalValuation: Number(invJson.summary.totalValuation ?? 0),
          totalUnits: Number(invJson.summary.totalUnits ?? 0),
          deadStockCount: Number(invJson.summary.deadStockCount ?? 0),
        });
      }

      const invRows: InventoryRow[] = (invJson.rows || [])
        .slice()
        .sort((a: InventoryRow, b: InventoryRow) => b.totalValue - a.totalValue)
        .slice(0, 10);
      setTopInventory(invRows);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(days);
  }, [days, loadAnalytics]);

  const filters = [
    { days: 7, label: 'آخر 7 أيام' },
    { days: 30, label: 'آخر 30 يوم' },
    { days: 90, label: 'آخر 90 يوم' },
    { days: 365, label: 'هذا العام' },
  ];

  return (
    <div className="p-6 space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">التحليلات الذكية</h1>
          <p className="text-sm text-gray-500 mt-1">
            تحليل المبيعات والأرباح وتقييم المخزون
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {filters.map((f) => (
            <button
              key={f.days}
              onClick={() => setDays(f.days)}
              className={`px-3 py-1.5 rounded-xl text-sm font-medium transition-colors ${
                days === f.days
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border text-gray-700 hover:bg-gray-50'
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            onClick={() => loadAnalytics(days)}
            className="p-2 border rounded-xl bg-white hover:bg-gray-50"
            title="تحديث"
          >
            <RefreshCw
              className={`h-4 w-4 text-gray-500 ${loading ? 'animate-spin' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border p-5 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-blue-50 text-blue-700">
            <DollarSign className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-gray-500">إجمالي المبيعات</div>
            <div className="text-2xl font-bold text-gray-900">
              {fmt(salesSummary.totalSales)} ج.م
            </div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border p-5 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-green-50 text-green-700">
            <TrendingUp className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-gray-500">مجمل الربح</div>
            <div className="text-2xl font-bold text-green-700">
              {fmt(salesSummary.totalGrossProfit)} ج.م
            </div>
          </div>
        </div>
        <div className="bg-white rounded-2xl border p-5 flex items-center gap-4">
          <div className="p-3 rounded-xl bg-purple-50 text-purple-700">
            <Package className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs text-gray-500">إجمالي قيمة المخزون</div>
            <div className="text-2xl font-bold text-gray-900">
              {fmt(inventorySummary.totalValuation)} ج.م
            </div>
            <div className="text-xs text-gray-400">
              {fmt(inventorySummary.totalUnits)} وحدة | راكد:{' '}
              {inventorySummary.deadStockCount}
            </div>
          </div>
        </div>
      </div>

      {/* Sales Chart */}
      <div className="bg-white rounded-2xl border p-5">
        <h2 className="font-semibold text-gray-700 mb-4">
          المبيعات ومجمل الربح حسب اليوم
        </h2>
        {loading ? (
          <div className="h-64 bg-gray-50 rounded-xl animate-pulse" />
        ) : salesChart.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-gray-400 text-sm">
            لا توجد مبيعات في هذه الفترة
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={salesChart}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v: number) => `${fmt(v)} ج.م`} />
              <Legend
                formatter={(v) => (v === 'sales' ? 'المبيعات' : 'مجمل الربح')}
              />
              <Bar dataKey="sales" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="profit" fill="#10B981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Top Inventory Value Table */}
      <div className="bg-white rounded-2xl border p-5">
        <h2 className="font-semibold text-gray-700 mb-4">
          أعلى 10 أصناف من حيث قيمة المخزون
        </h2>
        {loading ? (
          <div className="h-48 bg-gray-50 rounded-xl animate-pulse" />
        ) : topInventory.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">
            لا توجد بيانات مخزون
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-gray-500">
                <tr>
                  <th className="py-2 text-right">SKU</th>
                  <th className="py-2 text-right">الصنف</th>
                  <th className="py-2 text-right">الفئة</th>
                  <th className="py-2 text-left">الكمية</th>
                  <th className="py-2 text-left">متوسط التكلفة</th>
                  <th className="py-2 text-left">القيمة الإجمالية</th>
                </tr>
              </thead>
              <tbody>
                {topInventory.map((item) => (
                  <tr key={item.sku} className="border-b last:border-0">
                    <td className="py-2.5 font-mono text-xs">{item.sku}</td>
                    <td className="py-2.5 font-medium">{item.nameAr}</td>
                    <td className="py-2.5 text-gray-500">{item.categoryName}</td>
                    <td className="py-2.5 text-left">{fmt(item.totalQuantity)}</td>
                    <td className="py-2.5 text-left">{fmt(item.wac)} ج.م</td>
                    <td className="py-2.5 text-left font-semibold text-blue-700">
                      {fmt(item.totalValue)} ج.م
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
