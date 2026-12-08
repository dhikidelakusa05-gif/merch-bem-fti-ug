'use client';

import { useState, useMemo, useTransition } from 'react';
import Link from 'next/link';
import {
  logoutAdmin,
  toggleProductStatus,
  toggleProductPreOrder,
  deleteProduct,
  updateProductPriceAndStock,
  markOrderAsRetur,
} from './actions';
import AddProductForm from './AddProductForm';

export type AdminProductItem = {
  id: number;
  name: string;
  slug: string;
  description: string;
  price: number;
  stock: number;
  category: string;
  imageUrl: string;
  isPreOrder: boolean;
  isActive: boolean;
};

export type AdminOrderItemDetail = {
  id: number;
  productId: number;
  productName: string;
  size: string;
  quantity: number;
  price: number;
};

export type AdminOrderRecord = {
  id: number;
  orderCode: string;
  customerName: string;
  npm: string;
  kelas: string;
  whatsapp: string;
  deliveryMethod: string;
  notes: string | null;
  totalAmount: number;
  status: string;
  paymentProof: string | null;
  dateKey: string; // YYYY-MM-DD (WIB)
  dateLabel: string;
  items: AdminOrderItemDetail[];
};

type TabKey = 'dashboard' | 'produk' | 'laporan';
type StockTypeFilter = 'ALL' | 'READY' | 'PO';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const NAMA_BULAN_SINGKAT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

function formatWaLink(phone: string) {
  const cleaned = phone.replace(/\D/g, '');
  if (!cleaned || cleaned === '-') return null;
  if (cleaned.startsWith('0')) {
    return `https://wa.me/62${cleaned.slice(1)}`;
  }
  return `https://wa.me/${cleaned}`;
}

export default function AdminWorkspace({
  adminName,
  todayFormatted,
  products,
  orders,
}: {
  adminName: string;
  todayFormatted: string;
  products: AdminProductItem[];
  orders: AdminOrderRecord[];
}) {
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Bulan berjalan (WIB)
  const { currentYear, currentMonth, currentMonthKey, currentMonthLabel } = useMemo(() => {
    const wibNow = new Date(
      new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' })
    );
    const y = wibNow.getFullYear();
    const m = wibNow.getMonth();
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    return {
      currentYear: y,
      currentMonth: m,
      currentMonthKey: key,
      currentMonthLabel: `${NAMA_BULAN[m]} ${y}`,
    };
  }, []);

  // State Tab Produk
  const [productCategoryFilter, setProductCategoryFilter] = useState('Semua');
  const [productStockTypeFilter, setProductStockTypeFilter] =
    useState<StockTypeFilter>('ALL');
  const [editingPriceMap, setEditingPriceMap] = useState<Record<number, number>>({});
  const [editingStockMap, setEditingStockMap] = useState<Record<number, number>>({});
  const [savedProductId, setSavedProductId] = useState<number | null>(null);
  const [productError, setProductError] = useState<string | null>(null);
  const [isProductPending, startProductTransition] = useTransition();

  // State Tab Laporan
  const [reportSearch, setReportSearch] = useState('');
  const [selectedReportMonth, setSelectedReportMonth] = useState<string>(currentMonthKey);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number>(5);
  const [isReturPending, startReturTransition] = useTransition();

  // --- KALKULASI METRIK DASHBOARD (Hanya LUNAS yang dihitung pendapatan, RETUR dikurangi) ---
  const paidOrders = useMemo(
    () => orders.filter((o) => o.status === 'LUNAS'),
    [orders]
  );

  const returOrders = useMemo(
    () => orders.filter((o) => o.status === 'RETUR'),
    [orders]
  );

  // 1. Pendapatan Keseluruhan
  const totalPendapatan = useMemo(
    () => paidOrders.reduce((sum, o) => sum + o.totalAmount, 0),
    [paidOrders]
  );

  // 2. Pendapatan Bulanan (Bulan berjalan)
  const monthlyPaidOrders = useMemo(
    () => paidOrders.filter((o) => o.dateKey.startsWith(currentMonthKey)),
    [paidOrders, currentMonthKey]
  );

  const totalPendapatanBulanan = useMemo(
    () => monthlyPaidOrders.reduce((sum, o) => sum + o.totalAmount, 0),
    [monthlyPaidOrders]
  );

  const activeProductsCount = useMemo(
    () => products.filter((p) => p.isActive).length,
    [products]
  );

  const readyStockCount = useMemo(
    () => products.filter((p) => !p.isPreOrder).length,
    [products]
  );

  const preOrderCount = useMemo(
    () => products.filter((p) => p.isPreOrder).length,
    [products]
  );

  const outOfStockCount = useMemo(
    () => products.filter((p) => !p.isPreOrder && p.stock === 0).length,
    [products]
  );

  const lowStockCount = useMemo(
    () => products.filter((p) => !p.isPreOrder && p.stock > 0 && p.stock <= 10).length,
    [products]
  );

  const avgTransaction = useMemo(
    () =>
      paidOrders.length > 0 ? Math.round(totalPendapatan / paidOrders.length) : 0,
    [totalPendapatan, paidOrders.length]
  );

  // Grafik Penjualan Bulanan (6 Bulan Terakhir)
  const last6MonthsChart = useMemo(() => {
    const months: {
      key: string;
      label: string;
      fullLabel: string;
      total: number;
      count: number;
    }[] = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - i, 1);
      const yyyy = d.getFullYear();
      const mm = d.getMonth();
      const key = `${yyyy}-${String(mm + 1).padStart(2, '0')}`;
      const label = `${NAMA_BULAN_SINGKAT[mm]} ${String(yyyy).slice(-2)}`;
      const fullLabel = `${NAMA_BULAN[mm]} ${yyyy}`;

      const matched = paidOrders.filter((o) => o.dateKey.startsWith(key));
      const total = matched.reduce((sum, o) => sum + o.totalAmount, 0);
      months.push({ key, label, fullLabel, total, count: matched.length });
    }
    return months;
  }, [paidOrders, currentYear, currentMonth]);

  const chartMax = useMemo(() => {
    const rawMax = Math.max(...last6MonthsChart.map((d) => d.total), 100000);
    return Math.ceil(rawMax / 200000) * 200000;
  }, [last6MonthsChart]);

  // Produk Terlaris Top 5 (dari pesanan LUNAS)
  const topSellingProducts = useMemo(() => {
    const map = new Map<
      number,
      { productId: number; name: string; soldQty: number; revenue: number }
    >();

    for (const order of paidOrders) {
      for (const item of order.items) {
        const prev = map.get(item.productId) ?? {
          productId: item.productId,
          name: item.productName,
          soldQty: 0,
          revenue: 0,
        };
        prev.soldQty += item.quantity;
        prev.revenue += item.price * item.quantity;
        map.set(item.productId, prev);
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.soldQty - a.soldQty)
      .slice(0, 5);
  }, [paidOrders]);

  // Opsi Bulan pada Tab Laporan
  const reportMonthOptions = useMemo(() => {
    const map = new Map<string, string>();
    map.set(currentMonthKey, `${currentMonthLabel} (Berjalan)`);

    for (const o of orders) {
      const ym = o.dateKey.slice(0, 7);
      if (!map.has(ym)) {
        const [yStr, mStr] = ym.split('-');
        const mIdx = Number(mStr) - 1;
        map.set(ym, `${NAMA_BULAN[mIdx]} ${yStr}`);
      }
    }

    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, label]) => ({ key, label }));
  }, [orders, currentMonthKey, currentMonthLabel]);

  // Cek apakah bulan terpilih sudah selesai 1 bulan penuh (baru bisa unduh CSV)
  const isSelectedMonthCompleted = selectedReportMonth < currentMonthKey;

  const unlockNextMonthLabel = useMemo(() => {
    const [yStr, mStr] = selectedReportMonth.split('-');
    const y = Number(yStr);
    const m = Number(mStr) - 1;
    const nextM = m === 11 ? 0 : m + 1;
    const nextY = m === 11 ? y + 1 : y;
    return `1 ${NAMA_BULAN_SINGKAT[nextM]} ${nextY}`;
  }, [selectedReportMonth]);

  // Filter daftar pesanan di Tab Laporan
  const filteredReportOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchMonth = o.dateKey.startsWith(selectedReportMonth);
      const q = (reportSearch || globalSearch).trim().toLowerCase();
      const matchSearch =
        !q ||
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.npm.toLowerCase().includes(q);
      return matchMonth && matchSearch;
    });
  }, [orders, selectedReportMonth, reportSearch, globalSearch]);

  const filteredReportPaid = useMemo(
    () => filteredReportOrders.filter((o) => o.status === 'LUNAS'),
    [filteredReportOrders]
  );

  // --- EXPORT CSV LAPORAN (Excel-ready, hanya untuk bulan yang sudah selesai 1 bulan penuh) ---
  const handleExportCsv = () => {
    if (!isSelectedMonthCompleted) return;

    const monthOrders = orders
      .filter((o) => o.dateKey.startsWith(selectedReportMonth))
      .slice()
      .reverse();

    const headers = [
      'Kode Pesanan',
      'Tanggal',
      'Nama Pembeli',
      'NPM',
      'Kelas',
      'WhatsApp',
      'Region / Jalur',
      'Metode Bayar',
      'Status',
      'Total (Rp)',
      'Detail Item',
    ];

    let totalLunas = 0;
    let totalRetur = 0;
    let totalPendapatanBersih = 0;

    const rows = monthOrders.map((o) => {
      if (o.status === 'LUNAS') {
        totalLunas += 1;
        totalPendapatanBersih += o.totalAmount;
      } else {
        totalRetur += 1;
      }

      return [
        o.orderCode,
        o.dateLabel,
        `"${o.customerName.replace(/"/g, '""')}"`,
        o.npm,
        o.kelas,
        o.whatsapp,
        o.deliveryMethod,
        o.paymentProof || 'QRIS GoPay Merchant',
        o.status,
        o.status === 'RETUR' ? -o.totalAmount : o.totalAmount,
        `"${o.items
          .map((i) => `${i.productName} (${i.size}) x${i.quantity}`)
          .join(' | ')}"`,
      ].join(';');
    });

    const summaryRows = [
      '',
      `RINGKASAN LAPORAN BULANAN;${selectedReportMonth}`,
      `Total Pesanan Lunas;${totalLunas} transaksi`,
      `Total Pesanan Retur;${totalRetur} transaksi`,
      `Total Pendapatan Bersih (Rp);${totalPendapatanBersih}`,
    ];

    const csvContent =
      '\uFEFF' + [headers.join(';'), ...rows, ...summaryRows].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Laporan-Merch-BEM-FTI-${selectedReportMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Filter daftar produk di Tab Produk
  const filteredManageProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat =
        productCategoryFilter === 'Semua' ||
        p.category === productCategoryFilter;
      const matchType =
        productStockTypeFilter === 'ALL' ||
        (productStockTypeFilter === 'READY' && !p.isPreOrder) ||
        (productStockTypeFilter === 'PO' && p.isPreOrder);
      const q = globalSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchCat && matchType && matchSearch;
    });
  }, [products, productCategoryFilter, productStockTypeFilter, globalSearch]);

  const navItems: { key: TabKey; label: string; badge?: number }[] = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'produk', label: 'Produk', badge: products.length },
    { key: 'laporan', label: 'Laporan', badge: paidOrders.length },
  ];

  const tabTitles: Record<TabKey, string> = {
    dashboard: 'Dashboard',
    produk: 'Produk',
    laporan: 'Laporan',
  };

  const activeChartPoint = last6MonthsChart[hoveredMonthIdx] ?? last6MonthsChart[5];

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* SIDEBAR KIRI (Desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white lg:flex">
        <div>
          <div className="flex h-16 items-center gap-3 border-b border-slate-100 px-6">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500 text-white shadow-xs">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
                />
              </svg>
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-slate-900">
                FTI LEGACY
              </p>
              <p className="text-[10px] font-medium text-slate-400">
                Admin • Kabinet Nalasakti
              </p>
            </div>
          </div>

          <div className="px-4 py-6">
            <p className="px-3 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              Ruang Kerja Toko
            </p>
            <nav className="mt-3 space-y-1">
              {navItems.map((item) => {
                const isActive = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition ${
                      isActive
                        ? 'bg-sky-50 font-semibold text-sky-600'
                        : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {item.key === 'dashboard' && (
                        <svg
                          className="h-4 w-4"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"
                          />
                        </svg>
                      )}
                      {item.key === 'produk' && (
                        <svg
                          className="h-4 w-4"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
                          />
                        </svg>
                      )}
                      {item.key === 'laporan' && (
                        <svg
                          className="h-4 w-4"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                          />
                        </svg>
                      )}
                      {item.label}
                    </span>

                    {typeof item.badge === 'number' && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isActive
                            ? 'bg-sky-100 text-sky-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Bottom Sidebar Info & Logout */}
        <div className="space-y-3 p-4">
          <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-4 text-center">
            <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-sky-600">
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M18.364 5.636l-3.536 3.536m0 5.656l3.536 3.536M9.172 9.172L5.636 5.636m3.536 9.192l-3.536 3.536M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-5 0a4 4 0 11-8 0 4 4 0 018 0z"
                />
              </svg>
            </div>
            <p className="mt-2 text-xs font-bold text-slate-800">
              Katalog Publik
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Pantau tampilan toko mahasiswa.
            </p>
            <Link
              href="/"
              className="mt-2.5 inline-block rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              Buka Web Publik ↗
            </Link>
          </div>

          <form action={logoutAdmin}>
            <button
              type="submit"
              className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-red-50 hover:text-red-600"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
              Keluar
            </button>
          </form>
        </div>
      </aside>

      {/* MAIN AREA */}
      <div className="flex flex-1 flex-col">
        {/* TOP HEADER */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-xs sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden"
              aria-label="Menu"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>
            <span className="text-sm font-bold text-slate-800">
              {tabTitles[activeTab]}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="relative hidden sm:block">
              <svg
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (activeTab === 'dashboard' && e.target.value.trim()) {
                    setActiveTab('laporan');
                  }
                }}
                placeholder="Cari produk atau pesanan..."
                className="w-64 rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-4 pl-10 text-xs text-slate-700 placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:outline-none md:w-80"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 text-xs font-extrabold text-sky-700">
                {adminName.charAt(0).toUpperCase()}
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-bold text-slate-800">{adminName}</p>
                <p className="text-[10px] text-slate-400">Admin Bismit</p>
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
            <div className="grid grid-cols-3 gap-2">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`rounded-xl px-3 py-2 text-center text-xs font-semibold ${
                    activeTab === item.key
                      ? 'bg-sky-50 text-sky-600'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* CONTENT WORKSPACE */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-7 sm:px-8">
          {/* ==========================================================
              TAB 1: DASHBOARD (RINGKASAN TOKO)
             ========================================================== */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Ringkasan Toko
                  </p>
                  <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-slate-900">
                    Dashboard
                  </h1>
                  <p className="mt-1 text-xs text-slate-500">
                    Pantau performa penjualan dan aktivitas merchandise BEM FTI UG.
                  </p>
                </div>

                <div className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-2xs sm:self-auto">
                  <span>{todayFormatted}</span>
                </div>
              </div>

              {/* 5 KPI CARDS (Pendapatan Keseluruhan + Pendapatan Bulanan + 3 Kartu Operasional) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {/* Card 1: Total Pendapatan Keseluruhan */}
                <div className="relative overflow-hidden rounded-2xl bg-linear-to-br from-sky-500 to-blue-600 p-5 text-white shadow-sm">
                  <div className="flex items-start justify-between">
                    <p className="text-xs font-medium text-sky-100">
                      Total pendapatan
                    </p>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                      <svg
                        className="h-4 w-4 text-white"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"
                        />
                      </svg>
                    </div>
                  </div>
                  <p className="mt-3 text-xl font-extrabold tracking-tight xl:text-2xl">
                    {formatRupiah(totalPendapatan)}
                  </p>
                  <p className="mt-2 text-[11px] text-sky-100">
                    {paidOrders.length} pesanan lunas tercatat
                  </p>
                </div>

                {/* Card 2: Total Pendapatan Bulanan */}
                <div className="rounded-2xl border border-sky-200/90 bg-white p-5 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-medium text-slate-500">
                        Pendapatan bulanan
                      </p>
                      <span className="mt-0.5 inline-block text-[10px] font-semibold text-sky-600">
                        {currentMonthLabel}
                      </span>
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                        />
                      </svg>
                    </div>
                  </div>
                  <p className="mt-2 text-xl font-extrabold tracking-tight text-slate-900 xl:text-2xl">
                    {formatRupiah(totalPendapatanBulanan)}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    {monthlyPaidOrders.length} pesanan lunas tercatat
                  </p>
                </div>

                {/* Card 3: Total Produk */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <p className="text-xs font-medium text-slate-500">
                      Total produk
                    </p>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
                        />
                      </svg>
                    </div>
                  </div>
                  <p className="mt-3 text-xl font-extrabold text-slate-900 xl:text-2xl">
                    {products.length}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    {readyStockCount} Ready • {preOrderCount} PO
                    {outOfStockCount > 0 ? ` • ${outOfStockCount} Habis` : ''}
                  </p>
                </div>

                {/* Card 4: Stok Menipis & Habis */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <p className="text-xs font-medium text-slate-500">
                      Stok menipis
                    </p>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-500">
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                        />
                      </svg>
                    </div>
                  </div>
                  <p className="mt-3 text-xl font-extrabold text-slate-900 xl:text-2xl">
                    {lowStockCount + outOfStockCount}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    {outOfStockCount} habis (0) • {lowStockCount} ≤ 10 pcs ({activeProductsCount} aktif)
                  </p>
                </div>

                {/* Card 5: Rata-rata Pesanan */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <p className="text-xs font-medium text-slate-500">
                      Rata-rata pesanan
                    </p>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"
                        />
                      </svg>
                    </div>
                  </div>
                  <p className="mt-3 text-xl font-extrabold text-slate-900 xl:text-2xl">
                    {formatRupiah(avgTransaction)}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Dihitung dari pesanan lunas
                    {returOrders.length > 0 ? ` (${returOrders.length} retur)` : ''}
                  </p>
                </div>
              </div>

              {/* CHART PENJUALAN BULANAN + PRODUK TERLARIS */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs lg:col-span-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Penjualan bulanan
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Pergerakan pendapatan dalam 6 bulan terakhir
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {activeChartPoint && (
                        <span className="rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
                          {activeChartPoint.fullLabel}:{' '}
                          {formatRupiah(activeChartPoint.total)} ({activeChartPoint.count} lunas)
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                        6 bulan
                      </span>
                    </div>
                  </div>

                  {/* SVG Line & Area Chart */}
                  <div className="mt-6">
                    <svg
                      viewBox="0 0 640 220"
                      className="h-52 w-full overflow-visible"
                    >
                      <defs>
                        <linearGradient
                          id="salesAreaGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="0%"
                            stopColor="#0EA5E9"
                            stopOpacity="0.22"
                          />
                          <stop
                            offset="100%"
                            stopColor="#0EA5E9"
                            stopOpacity="0.0"
                          />
                        </linearGradient>
                      </defs>

                      {[0, 0.25, 0.5, 0.75, 1].map((step) => {
                        const y = 180 - step * 150;
                        const val = Math.round(chartMax * step);
                        return (
                          <g key={step}>
                            <line
                              x1="65"
                              y1={y}
                              x2="620"
                              y2={y}
                              stroke="#F1F5F9"
                              strokeWidth="1"
                            />
                            <text
                              x="56"
                              y={y + 4}
                              textAnchor="end"
                              className="fill-slate-400 text-[10px]"
                            >
                              {val === 0
                                ? 'Rp0'
                                : `Rp${(val / 1000).toLocaleString('id-ID')}k`}
                            </text>
                          </g>
                        );
                      })}

                      {(() => {
                        const points = last6MonthsChart.map((d, idx) => {
                          const x = 90 + idx * 102;
                          const y = 180 - (d.total / chartMax) * 150;
                          return { x, y, idx, ...d };
                        });

                        const polylineStr = points
                          .map((p) => `${p.x},${p.y}`)
                          .join(' ');
                        const areaStr = `90,180 ${polylineStr} ${
                          points[points.length - 1].x
                        },180`;

                        return (
                          <>
                            <polygon
                              points={areaStr}
                              fill="url(#salesAreaGrad)"
                            />
                            <polyline
                              fill="none"
                              stroke="#0EA5E9"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              points={polylineStr}
                            />
                            {points.map((p) => {
                              const isHovered = hoveredMonthIdx === p.idx;
                              return (
                                <g
                                  key={p.key}
                                  className="cursor-pointer"
                                  onMouseEnter={() => setHoveredMonthIdx(p.idx)}
                                >
                                  <circle
                                    cx={p.x}
                                    cy={p.y}
                                    r={isHovered ? '6' : '4.5'}
                                    fill="#FFFFFF"
                                    stroke="#0EA5E9"
                                    strokeWidth={isHovered ? '3' : '2.5'}
                                  />
                                  <text
                                    x={p.x}
                                    y="204"
                                    textAnchor="middle"
                                    className={`text-[10px] ${
                                      isHovered
                                        ? 'fill-sky-600 font-bold'
                                        : 'fill-slate-400'
                                    }`}
                                  >
                                    {p.label}
                                  </text>
                                </g>
                              );
                            })}
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                </div>

                {/* Produk Terlaris */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Produk terlaris
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Berdasarkan jumlah terjual
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('produk')}
                      className="text-xs font-semibold text-sky-600 hover:underline"
                    >
                      Produk ↗
                    </button>
                  </div>

                  {topSellingProducts.length === 0 ? (
                    <div className="mt-8 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                      Belum ada data penjualan produk.
                    </div>
                  ) : (
                    <div className="mt-5 space-y-4">
                      {topSellingProducts.map((item, idx) => (
                        <div
                          key={item.productId}
                          className="flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-500">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div>
                              <p className="line-clamp-1 text-xs font-bold text-slate-800">
                                {item.name}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {item.soldQty} terjual
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 text-xs font-bold text-slate-800">
                            {formatRupiah(item.revenue)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* PESANAN TERBARU */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Pesanan terbaru
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Aktivitas pembelian mahasiswa terkini
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('laporan')}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Lihat semua →
                  </button>
                </div>

                {orders.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
                    Belum ada pesanan masuk.
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-170 text-left">
                      <thead>
                        <tr className="border-b border-slate-100 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                          <th className="py-3">Kode</th>
                          <th className="py-3">Produk & Pembeli</th>
                          <th className="py-3">Region / Jalur</th>
                          <th className="py-3">Tanggal</th>
                          <th className="py-3">Status</th>
                          <th className="py-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {orders.slice(0, 8).map((order) => (
                          <tr key={order.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 font-mono font-bold text-sky-600">
                              {order.orderCode}
                            </td>
                            <td className="py-3.5">
                              <p className="font-semibold text-slate-800">
                                {order.items[0]?.productName ?? 'Merchandise'}
                                {order.items.length > 1
                                  ? ` (+${order.items.length - 1} item)`
                                  : ''}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                {order.customerName} ({order.npm})
                              </p>
                            </td>
                            <td className="py-3.5 text-slate-600">
                              {order.deliveryMethod}
                            </td>
                            <td className="py-3.5 text-slate-500">
                              {order.dateLabel}
                            </td>
                            <td className="py-3.5">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                                  order.status === 'RETUR'
                                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {order.status}
                              </span>
                            </td>
                            <td className="py-3.5 text-right font-bold text-slate-900">
                              {formatRupiah(order.totalAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==========================================================
              TAB 2: PRODUK (STOK, READY STOCK & PRE-ORDER)
             ========================================================== */}
          {activeTab === 'produk' && (
            <div className="space-y-6">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Inventaris Katalog & Batch
                </p>
                <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900">
                  Manajemen Produk
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  Atur status Ready Stock (Batch 1–2) atau Pre-Order (Batch 3–4), ubah harga, dan kelola jumlah stok per produk.
                </p>
              </div>

              <div className="grid gap-8 lg:grid-cols-3">
                <div className="lg:col-span-1">
                  <AddProductForm />
                </div>

                <div className="lg:col-span-2">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                    <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Daftar Produk di Database ({filteredManageProducts.length})
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Pilih mode Ready Stock / Pre-Order atau ubah harga & stok langsung di setiap baris.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { key: 'ALL', label: `Semua (${products.length})` },
                            {
                              key: 'READY',
                              label: `Ready Stock (${readyStockCount})`,
                            },
                            { key: 'PO', label: `Pre-Order (${preOrderCount})` },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setProductStockTypeFilter(tab.key)}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                              productStockTypeFilter === tab.key
                                ? 'bg-slate-900 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {['Semua', 'Apparel', 'Aksesoris'].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setProductCategoryFilter(cat)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            productCategoryFilter === cat
                              ? 'bg-sky-500 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    {productError && (
                      <div className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-600">
                        {productError}
                      </div>
                    )}

                    {filteredManageProducts.length === 0 ? (
                      <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
                        Tidak ada produk yang cocok dengan filter.
                      </div>
                    ) : (
                      <div className="mt-4 divide-y divide-slate-100">
                        {filteredManageProducts.map((product) => {
                          const draftPrice =
                            editingPriceMap[product.id] ?? product.price;
                          const draftStock =
                            editingStockMap[product.id] ?? product.stock;
                          const isChanged =
                            draftPrice !== product.price ||
                            draftStock !== product.stock;
                          const isJustSaved = savedProductId === product.id;

                          return (
                            <div
                              key={product.id}
                              className="flex flex-col justify-between gap-4 py-4"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-sm font-bold text-slate-900">
                                      {product.name}
                                    </p>
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                      {product.category}
                                    </span>
                                    <span
                                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                        product.isPreOrder
                                          ? 'bg-amber-100 text-amber-800'
                                          : product.stock === 0
                                            ? 'bg-rose-100 text-rose-700'
                                            : 'bg-sky-100 text-sky-800'
                                      }`}
                                    >
                                      {product.isPreOrder
                                        ? 'Pre-Order'
                                        : product.stock === 0
                                          ? 'Stok Habis (0)'
                                          : 'Ready Stock'}
                                    </span>
                                    <span
                                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                        product.isActive
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-slate-200 text-slate-600'
                                      }`}
                                    >
                                      {product.isActive
                                        ? 'Aktif'
                                        : 'Disembunyikan'}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-sky-600">
                                    {formatRupiah(product.price)} •{' '}
                                    {product.isPreOrder
                                      ? `Kuota PO: ${product.stock} pcs`
                                      : `Stok Tersedia: ${product.stock} pcs`}
                                  </p>
                                </div>

                                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                                  <button
                                    type="button"
                                    disabled={isProductPending}
                                    onClick={() => {
                                      if (!product.isPreOrder) return;
                                      startProductTransition(async () => {
                                        const res = await toggleProductPreOrder(
                                          product.id,
                                          false
                                        );
                                        if (res.error) {
                                          setProductError(res.error);
                                        } else {
                                          setProductError(null);
                                          setSavedProductId(product.id);
                                        }
                                      });
                                    }}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                      !product.isPreOrder
                                        ? 'bg-sky-600 text-white shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Ready Stock
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isProductPending}
                                    onClick={() => {
                                      if (product.isPreOrder) return;
                                      startProductTransition(async () => {
                                        const res = await toggleProductPreOrder(
                                          product.id,
                                          true
                                        );
                                        if (res.error) {
                                          setProductError(res.error);
                                        } else {
                                          setProductError(null);
                                          setSavedProductId(product.id);
                                        }
                                      });
                                    }}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                      product.isPreOrder
                                        ? 'bg-amber-500 text-white shadow-2xs'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    Pre-Order
                                  </button>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                                  <span className="mr-1 text-[11px] font-medium text-slate-500">
                                    Rp
                                  </span>
                                  <input
                                    type="number"
                                    min={100}
                                    step={500}
                                    value={draftPrice}
                                    onChange={(e) => {
                                      setSavedProductId(null);
                                      setProductError(null);
                                      setEditingPriceMap((prev) => ({
                                        ...prev,
                                        [product.id]: Number(e.target.value),
                                      }));
                                    }}
                                    aria-label={`Harga ${product.name}`}
                                    className="w-24 bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
                                  />
                                </div>

                                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
                                  <span className="mr-1.5 text-[11px] font-medium text-slate-500">
                                    {product.isPreOrder ? 'Kuota PO:' : 'Stok:'}
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    value={draftStock}
                                    onChange={(e) => {
                                      setSavedProductId(null);
                                      setProductError(null);
                                      setEditingStockMap((prev) => ({
                                        ...prev,
                                        [product.id]: Number(e.target.value),
                                      }));
                                    }}
                                    aria-label={`Stok ${product.name}`}
                                    className="w-14 bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
                                  />
                                </div>

                                {isChanged && (
                                  <button
                                    type="button"
                                    disabled={isProductPending}
                                    onClick={() =>
                                      startProductTransition(async () => {
                                        const res =
                                          await updateProductPriceAndStock(
                                            product.id,
                                            draftPrice,
                                            draftStock
                                          );
                                        if (res.error) {
                                          setProductError(res.error);
                                        } else {
                                          setProductError(null);
                                          setSavedProductId(product.id);
                                        }
                                      })
                                    }
                                    className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-sky-600 disabled:opacity-60"
                                  >
                                    Simpan
                                  </button>
                                )}

                                {!isChanged && isJustSaved && (
                                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700">
                                    ✓ Tersimpan
                                  </span>
                                )}

                                <form action={toggleProductStatus}>
                                  <input
                                    type="hidden"
                                    name="id"
                                    value={product.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="isActive"
                                    value={String(product.isActive)}
                                  />
                                  <button
                                    type="submit"
                                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                  >
                                    {product.isActive
                                      ? 'Sembunyikan'
                                      : 'Tampilkan'}
                                  </button>
                                </form>

                                <form action={deleteProduct}>
                                  <input
                                    type="hidden"
                                    name="id"
                                    value={product.id}
                                  />
                                  <button
                                    type="submit"
                                    className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100"
                                  >
                                    Hapus
                                  </button>
                                </form>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================================
              TAB 3: LAPORAN & PESANAN MASUK
             ========================================================== */}
          {activeTab === 'laporan' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Rekap Transaksi Lunas
                  </p>
                  <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900">
                    Laporan & Pesanan Masuk
                  </h1>
                  <p className="mt-1 text-xs text-slate-500">
                    Seluruh pesanan yang masuk telah terbayar lunas. Laporan CSV ke Excel otomatis terbuka setelah data 1 bulan penuh terkumpul.
                  </p>
                </div>

                <div className="flex flex-col items-start gap-1 sm:items-end">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={!isSelectedMonthCompleted}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs transition ${
                      isSelectedMonthCompleted
                        ? 'bg-sky-500 text-white hover:bg-sky-600'
                        : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
                    }`}
                  >
                    {isSelectedMonthCompleted
                      ? 'Unduh Laporan CSV ↓'
                      : 'Unduh Laporan CSV 🔒'}
                  </button>
                  {!isSelectedMonthCompleted && (
                    <span className="text-[11px] font-medium text-amber-600">
                      Menunggu 1 bulan penuh • Terbuka {unlockNextMonthLabel}
                    </span>
                  )}
                </div>
              </div>

              {/* Filter Bulan & Search Bar */}
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <select
                    value={selectedReportMonth}
                    onChange={(e) => setSelectedReportMonth(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-800 focus:border-sky-400 focus:outline-none"
                  >
                    {reportMonthOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <p className="font-semibold text-slate-600">
                    Total Pesanan Lunas:{' '}
                    <span className="font-extrabold text-emerald-600">
                      {filteredReportPaid.length} transaksi
                    </span>
                  </p>
                </div>

                <input
                  type="text"
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder="Filter kode / nama / NPM..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-700 focus:border-sky-400 focus:outline-none sm:w-72"
                />
              </div>

              {/* List Pesanan */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                {filteredReportOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                    Tidak ada pesanan pada periode ini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredReportOrders.map((order) => {
                      const waUrl = formatWaLink(order.whatsapp);
                      return (
                        <div
                          key={order.id}
                          className="flex flex-col justify-between gap-3 py-5 lg:flex-row lg:items-center"
                        >
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-extrabold text-sky-600">
                                {order.orderCode}
                              </span>
                              <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                                {order.deliveryMethod}
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                                  order.status === 'RETUR'
                                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {order.status}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                • {order.dateLabel}
                              </span>
                            </div>

                            <p className="text-xs font-bold text-slate-800">
                              {order.customerName}{' '}
                              <span className="font-normal text-slate-500">
                                ({order.npm} • {order.kelas})
                              </span>
                            </p>

                            <div className="text-xs text-slate-600">
                              {order.items.map((item) => (
                                <p key={item.id}>
                                  •{' '}
                                  <span className="font-medium">
                                    {item.productName}
                                  </span>{' '}
                                  ({item.size}) × {item.quantity} —{' '}
                                  <span className="font-semibold text-slate-800">
                                    {formatRupiah(item.price * item.quantity)}
                                  </span>
                                </p>
                              ))}
                              <p
                                className={`mt-1 font-extrabold ${
                                  order.status === 'RETUR'
                                    ? 'text-rose-600 line-through'
                                    : 'text-sky-600'
                                }`}
                              >
                                Total Bayar: {formatRupiah(order.totalAmount)}{' '}
                                {order.paymentProof
                                  ? `(${order.paymentProof})`
                                  : '(QRIS GoPay Merchant)'}
                              </p>
                            </div>

                            {order.notes && (
                              <p className="text-[11px] text-slate-500">
                                Catatan:{' '}
                                <span className="italic">{order.notes}</span>
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {order.status === 'LUNAS' && (
                              <button
                                type="button"
                                disabled={isReturPending}
                                onClick={() => {
                                  if (
                                    !window.confirm(
                                      `Tandai pesanan ${order.orderCode} sebagai RETUR? Pendapatan akan dikurangi dan stok dikembalikan.`
                                    )
                                  ) {
                                    return;
                                  }
                                  startReturTransition(async () => {
                                    await markOrderAsRetur(order.id);
                                  });
                                }}
                                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                              >
                                Retur
                              </button>
                            )}

                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                              >
                                Chat WA Pembeli ({order.whatsapp}) ↗
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}