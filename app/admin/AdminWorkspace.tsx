'use client';

import { useState, useMemo, useTransition } from 'react';
import Link from 'next/link';
import {
  logoutAdmin,
  toggleProductStatus,
  deleteProduct,
  updateOrderStatus,
  createPosTransaction,
  updateProductStock,
  PosReceiptData,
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
  dateKey: string; // YYYY-MM-DD
  dateLabel: string; // e.g. "30 Nov 2026"
  items: AdminOrderItemDetail[];
};

type TabKey = 'dashboard' | 'produk' | 'transaksi' | 'laporan';

type PosCartEntry = {
  key: string;
  product: AdminProductItem;
  size: string;
  quantity: number;
};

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

function getStatusBadge(status: string) {
  switch (status) {
    case 'LUNAS':
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
    case 'SELESAI':
      return 'bg-sky-50 text-sky-700 border border-sky-200';
    case 'BATAL':
      return 'bg-red-50 text-red-700 border border-red-200';
    default:
      return 'bg-amber-50 text-amber-700 border border-amber-200';
  }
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

  // State Tab Produk
  const [productCategoryFilter, setProductCategoryFilter] = useState('Semua');
  const [editingStockMap, setEditingStockMap] = useState<Record<number, number>>({});
  const [isStockPending, startStockTransition] = useTransition();

  // State Tab Transaksi (POS Kasir)
  const [posSearch, setPosSearch] = useState('');
  const [posCategory, setPosCategory] = useState('Semua produk');
  const [posCart, setPosCart] = useState<PosCartEntry[]>([]);
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState('Tunai (Cash)');
  const [posCustomerName, setPosCustomerName] = useState('');
  const [posFeedback, setPosFeedback] = useState<{
    type: 'error' | 'success';
    text: string;
  } | null>(null);
  const [lastReceipt, setLastReceipt] = useState<PosReceiptData | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [isPosPending, startPosTransition] = useTransition();

  // State Tab Laporan
  const [reportStatusFilter, setReportStatusFilter] = useState('SEMUA');
  const [reportSearch, setReportSearch] = useState('');

  // --- KALKULASI METRIK DASHBOARD ---
  const validOrders = useMemo(
    () => orders.filter((o) => o.status !== 'BATAL'),
    [orders]
  );

  const totalPendapatan = useMemo(
    () => validOrders.reduce((sum, o) => sum + o.totalAmount, 0),
    [validOrders]
  );

  const lunasPendapatan = useMemo(
    () =>
      orders
        .filter((o) => o.status === 'LUNAS' || o.status === 'SELESAI')
        .reduce((sum, o) => sum + o.totalAmount, 0),
    [orders]
  );

  const activeProductsCount = useMemo(
    () => products.filter((p) => p.isActive).length,
    [products]
  );

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock <= 10).length,
    [products]
  );

  const avgTransaction = useMemo(
    () =>
      validOrders.length > 0
        ? Math.round(totalPendapatan / validOrders.length)
        : 0,
    [totalPendapatan, validOrders.length]
  );

  // Grafik Penjualan 7 Hari Terakhir
  const last7DaysChart = useMemo(() => {
    const days: { key: string; label: string; total: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const key = `${yyyy}-${mm}-${dd}`;
      const label = d.toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
      });
      const total = validOrders
        .filter((o) => o.dateKey === key)
        .reduce((sum, o) => sum + o.totalAmount, 0);
      days.push({ key, label, total });
    }
    return days;
  }, [validOrders]);

  const chartMax = useMemo(() => {
    const rawMax = Math.max(...last7DaysChart.map((d) => d.total), 100000);
    return Math.ceil(rawMax / 50000) * 50000;
  }, [last7DaysChart]);

  // Produk Terlaris Top 5
  const topSellingProducts = useMemo(() => {
    const map = new Map<
      number,
      { productId: number; name: string; soldQty: number; revenue: number }
    >();

    for (const order of validOrders) {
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
  }, [validOrders]);

  // Kategori unik dari produk
  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category || 'Lainnya'));
    return ['Semua produk', ...Array.from(set)];
  }, [products]);

  // --- LOGIKA KERANJANG POS ---
  const filteredPosProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.isActive) return false;
      const matchCat =
        posCategory === 'Semua produk' || p.category === posCategory;
      const matchSearch =
        !posSearch.trim() ||
        p.name.toLowerCase().includes(posSearch.toLowerCase()) ||
        p.category.toLowerCase().includes(posSearch.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [products, posCategory, posSearch]);

  const addToPosCart = (product: AdminProductItem) => {
    setPosFeedback(null);
    if (!product.isPreOrder && product.stock <= 0) {
      setPosFeedback({
        type: 'error',
        text: `Stok "${product.name}" sedang habis.`,
      });
      return;
    }

    const defaultSize = product.category === 'Apparel' ? 'L' : 'Standar';
    const key = `${product.id}-${defaultSize}`;

    setPosCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        if (!product.isPreOrder && existing.quantity + 1 > product.stock) {
          setPosFeedback({
            type: 'error',
            text: `Maksimal stok "${product.name}" adalah ${product.stock}.`,
          });
          return prev;
        }
        return prev.map((c) =>
          c.key === key ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { key, product, size: defaultSize, quantity: 1 }];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setPosCart((prev) =>
      prev
        .map((c) => {
          if (c.key !== key) return c;
          const nextQty = c.quantity + delta;
          if (nextQty <= 0) return null;
          if (!c.product.isPreOrder && nextQty > c.product.stock) return c;
          return { ...c, quantity: nextQty };
        })
        .filter(Boolean) as PosCartEntry[]
    );
  };

  const updateCartSize = (key: string, newSize: string) => {
    setPosCart((prev) =>
      prev.map((c) =>
        c.key === key
          ? { ...c, size: newSize, key: `${c.product.id}-${newSize}` }
          : c
      )
    );
  };

  const posSubtotal = useMemo(
    () =>
      posCart.reduce((sum, item) => sum + item.product.price * item.quantity, 0),
    [posCart]
  );

  const posDiscountAmount = useMemo(
    () =>
      Math.round(
        (posSubtotal * Math.min(100, Math.max(0, discountPercent || 0))) / 100
      ),
    [posSubtotal, discountPercent]
  );

  const posTotal = Math.max(0, posSubtotal - posDiscountAmount);

  const handleSavePosTransaction = () => {
    if (posCart.length === 0) return;
    setPosFeedback(null);

    startPosTransition(async () => {
      const res = await createPosTransaction({
        items: posCart.map((c) => ({
          productId: c.product.id,
          size: c.size,
          quantity: c.quantity,
        })),
        discountPercent,
        paymentMethod,
        customerName: posCustomerName,
      });

      if (res.error) {
        setPosFeedback({ type: 'error', text: res.error });
        return;
      }

      if (res.receipt) {
        setLastReceipt(res.receipt);
        setPosCart([]);
        setDiscountPercent(0);
        setPosCustomerName('');
        setPosFeedback({
          type: 'success',
          text: `Transaksi ${res.receipt.orderCode} berhasil disimpan!`,
        });
        setShowReceiptModal(true);
      }
    });
  };

  // --- EXPORT CSV LAPORAN ---
  const handleExportCsv = () => {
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

    const rows = orders.map((o) => [
      o.orderCode,
      o.dateLabel,
      `"${o.customerName.replace(/"/g, '""')}"`,
      o.npm,
      o.kelas,
      o.whatsapp,
      o.deliveryMethod,
      o.paymentProof || '-',
      o.status,
      o.totalAmount,
      `"${o.items
        .map((i) => `${i.productName} (${i.size}) x${i.quantity}`)
        .join('; ')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Laporan-Merch-BEM-FTI-UG.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filter daftar produk di Tab Produk
  const filteredManageProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat =
        productCategoryFilter === 'Semua' ||
        p.category === productCategoryFilter;
      const q = globalSearch.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [products, productCategoryFilter, globalSearch]);

  // Filter daftar pesanan di Tab Laporan
  const filteredReportOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchStatus =
        reportStatusFilter === 'SEMUA' || o.status === reportStatusFilter;
      const q = (reportSearch || globalSearch).trim().toLowerCase();
      const matchSearch =
        !q ||
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.npm.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [orders, reportStatusFilter, reportSearch, globalSearch]);

  const navItems: { key: TabKey; label: string; badge?: number }[] = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'produk', label: 'Produk', badge: products.length },
    { key: 'transaksi', label: 'Transaksi' },
    { key: 'laporan', label: 'Laporan', badge: orders.length },
  ];

  const tabTitles: Record<TabKey, string> = {
    dashboard: 'Dashboard',
    produk: 'Produk',
    transaksi: 'Transaksi',
    laporan: 'Laporan',
  };

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* SIDEBAR KIRI (Desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200/80 bg-white lg:flex">
        <div>
          {/* Brand Logo */}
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
                POS Merch FTI
              </p>
              <p className="text-[10px] font-medium text-slate-400">
                BEM FTI UG • Nalasakti
              </p>
            </div>
          </div>

          {/* Navigation Menu */}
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
                      {item.key === 'transaksi' && (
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
                            d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"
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
            {/* Mobile Menu Toggle */}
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
            {/* Search Input */}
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
                placeholder="Cari produk atau transaksi..."
                className="w-64 rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-4 pl-10 text-xs text-slate-700 placeholder:text-slate-400 focus:border-sky-400 focus:bg-white focus:outline-none md:w-80"
              />
            </div>

            {/* User Profile Pill */}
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
            <div className="grid grid-cols-2 gap-2">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`rounded-xl px-3 py-2 text-left text-xs font-semibold ${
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
              {/* Header Section */}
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

              {/* 4 KPI CARDS */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {/* Card 1: Total Pendapatan (Biru Utama) */}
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
                  <p className="mt-3 text-2xl font-extrabold tracking-tight">
                    {formatRupiah(totalPendapatan)}
                  </p>
                  <p className="mt-2 text-[11px] text-sky-100">
                    {validOrders.length} transaksi tercatat ({formatRupiah(lunasPendapatan)} lunas)
                  </p>
                </div>

                {/* Card 2: Total Produk */}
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
                  <p className="mt-3 text-2xl font-extrabold text-slate-900">
                    {products.length}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    {activeProductsCount} produk aktif di katalog
                  </p>
                </div>

                {/* Card 3: Stok Menipis */}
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
                  <p className="mt-3 text-2xl font-extrabold text-slate-900">
                    {lowStockCount}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Stok 10 atau kurang
                  </p>
                </div>

                {/* Card 4: Rata-rata Transaksi */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <p className="text-xs font-medium text-slate-500">
                      Rata-rata transaksi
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
                  <p className="mt-3 text-2xl font-extrabold text-slate-900">
                    {formatRupiah(avgTransaction)}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-400">
                    Dihitung dari transaksi tersimpan
                  </p>
                </div>
              </div>

              {/* CHART PENJUALAN HARIAN + PRODUK TERLARIS */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* Grafik Penjualan 7 Hari Terakhir */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs lg:col-span-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        Penjualan harian
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Pergerakan pendapatan dalam 7 hari terakhir
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                      7 hari
                    </span>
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

                      {/* Horizontal Gridlines & Y Labels */}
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

                      {/* Polyline & Area */}
                      {(() => {
                        const points = last7DaysChart.map((d, idx) => {
                          const x = 85 + idx * 86;
                          const y = 180 - (d.total / chartMax) * 150;
                          return { x, y, ...d };
                        });

                        const polylineStr = points
                          .map((p) => `${p.x},${p.y}`)
                          .join(' ');
                        const areaStr = `85,180 ${polylineStr} ${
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
                            {points.map((p) => (
                              <g key={p.key}>
                                <circle
                                  cx={p.x}
                                  cy={p.y}
                                  r="4.5"
                                  fill="#FFFFFF"
                                  stroke="#0EA5E9"
                                  strokeWidth="2.5"
                                />
                                <text
                                  x={p.x}
                                  y="204"
                                  textAnchor="middle"
                                  className="fill-slate-400 text-[10px]"
                                >
                                  {p.label}
                                </text>
                              </g>
                            ))}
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
                      onClick={() => setActiveTab('transaksi')}
                      className="text-xs font-semibold text-sky-600 hover:underline"
                    >
                      Kasir ↗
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

              {/* TRANSAKSI TERBARU */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      Transaksi terbaru
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Aktivitas penjualan terkini
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('laporan')}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Lihat transaksi →
                  </button>
                </div>

                {orders.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-400">
                    Belum ada transaksi masuk.
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left">
                      <thead>
                        <tr className="border-b border-slate-100 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                          <th className="py-3">Transaksi</th>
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
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${getStatusBadge(
                                  order.status
                                )}`}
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
              TAB 2: PRODUK (MANAJEMEN KATALOG & STOK)
             ========================================================== */}
          {activeTab === 'produk' && (
            <div className="space-y-6">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Inventaris Katalog
                </p>
                <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900">
                  Manajemen Produk
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  Tambah merchandise baru, atur ketersediaan stok, atau sembunyikan item dari web publik.
                </p>
              </div>

              <div className="grid gap-8 lg:grid-cols-3">
                <div className="lg:col-span-1">
                  <AddProductForm />
                </div>

                <div className="lg:col-span-2">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Daftar Produk di Database ({filteredManageProducts.length})
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Ubah stok langsung atau kelola status tayang.
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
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
                    </div>

                    {filteredManageProducts.length === 0 ? (
                      <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
                        Tidak ada produk yang cocok dengan filter.
                      </div>
                    ) : (
                      <div className="mt-4 divide-y divide-slate-100">
                        {filteredManageProducts.map((product) => {
                          const draftStock =
                            editingStockMap[product.id] ?? product.stock;
                          const isChanged = draftStock !== product.stock;

                          return (
                            <div
                              key={product.id}
                              className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-bold text-slate-900">
                                    {product.name}
                                  </p>
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                    {product.category}
                                  </span>
                                  <span
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                      product.isPreOrder
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-sky-100 text-sky-800'
                                    }`}
                                  >
                                    {product.isPreOrder ? 'Pre-Order' : 'Ready'}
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
                                  {formatRupiah(product.price)}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {/* Quick Stock Control */}
                                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                                  <span className="mr-1.5 text-[11px] text-slate-500">
                                    Stok:
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    value={draftStock}
                                    onChange={(e) =>
                                      setEditingStockMap((prev) => ({
                                        ...prev,
                                        [product.id]: Number(e.target.value),
                                      }))
                                    }
                                    className="w-14 bg-transparent text-xs font-bold text-slate-800 focus:outline-none"
                                  />
                                  {isChanged && (
                                    <button
                                      type="button"
                                      disabled={isStockPending}
                                      onClick={() =>
                                        startStockTransition(async () => {
                                          await updateProductStock(
                                            product.id,
                                            draftStock
                                          );
                                        })
                                      }
                                      className="ml-1 rounded bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-sky-600"
                                    >
                                      Simpan
                                    </button>
                                  )}
                                </div>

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
              TAB 3: TRANSAKSI (KASIR POS LANGSUNG)
             ========================================================== */}
          {activeTab === 'transaksi' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-slate-900">
                    Transaksi
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Pilih produk untuk membuat transaksi penjualan langsung di stand / sekretariat.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('laporan')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
                >
                  Riwayat transaksi
                </button>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* Kolom Kiri: Katalog Produk Kasir */}
                <div className="space-y-4 lg:col-span-2">
                  {/* Search + Counter */}
                  <div className="flex items-center gap-3">
                    <div className="relative flex-1">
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
                        value={posSearch}
                        onChange={(e) => setPosSearch(e.target.value)}
                        placeholder="Cari produk..."
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-xs text-slate-800 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    <span className="shrink-0 text-xs font-medium text-slate-400">
                      {filteredPosProducts.length} produk
                    </span>
                  </div>

                  {/* Filter Pills */}
                  <div className="flex flex-wrap gap-2">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setPosCategory(cat)}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                          posCategory === cat
                            ? 'border-sky-200 bg-sky-50 text-sky-600'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Grid Kartu Produk */}
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredPosProducts.map((product) => {
                      const outOfStock =
                        !product.isPreOrder && product.stock <= 0;
                      return (
                        <button
                          key={product.id}
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addToPosCart(product)}
                          className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                            outOfStock
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-60'
                              : 'border-slate-200/90 bg-white hover:border-sky-400 hover:shadow-sm'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 group-hover:bg-sky-500 group-hover:text-white">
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
                                    d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
                                  />
                                </svg>
                              </div>
                              {product.isPreOrder && (
                                <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                  PO
                                </span>
                              )}
                            </div>

                            <p className="mt-3 line-clamp-1 text-xs font-bold text-slate-900">
                              {product.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {product.category}
                            </p>
                          </div>

                          <div className="mt-4 flex items-center justify-between pt-2">
                            <span className="text-xs font-extrabold text-sky-600">
                              {formatRupiah(product.price)}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              Stok {product.stock}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Kolom Kanan: Panel Keranjang Kasir */}
                <div className="lg:col-span-1">
                  <div className="sticky top-22 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Keranjang
                        </h2>
                        <p className="text-[11px] text-slate-400">
                          {posCart.reduce((s, c) => s + c.quantity, 0)} produk dipilih
                        </p>
                      </div>
                      {posCart.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPosCart([])}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500"
                          title="Kosongkan keranjang"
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
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                            />
                          </svg>
                        </button>
                      )}
                    </div>

                    {/* Isi Keranjang */}
                    {posCart.length === 0 ? (
                      <div className="my-6 rounded-xl border border-dashed border-slate-200 py-10 text-center">
                        <p className="text-xs font-semibold text-slate-500">
                          Keranjang masih kosong
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Klik produk di samping untuk memulai.
                        </p>
                      </div>
                    ) : (
                      <div className="my-4 max-h-64 space-y-3 overflow-y-auto pr-1">
                        {posCart.map((entry) => (
                          <div
                            key={entry.key}
                            className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-bold text-slate-800">
                                  {entry.product.name}
                                </p>
                                <p className="text-[11px] text-sky-600">
                                  {formatRupiah(entry.product.price)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => updateCartQty(entry.key, -1)}
                                  className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100"
                                >
                                  -
                                </button>
                                <span className="w-5 text-center text-xs font-bold text-slate-800">
                                  {entry.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateCartQty(entry.key, 1)}
                                  className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-100"
                                >
                                  +
                                </button>
                              </div>
                            </div>

                            {entry.product.category === 'Apparel' && (
                              <div className="mt-2 flex items-center gap-1">
                                <span className="mr-1 text-[10px] text-slate-400">
                                  Ukuran:
                                </span>
                                {['S', 'M', 'L', 'XL', 'XXL'].map((sz) => (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() =>
                                      updateCartSize(entry.key, sz)
                                    }
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                      entry.size === sz
                                        ? 'bg-sky-500 text-white'
                                        : 'bg-white text-slate-500 border border-slate-200'
                                    }`}
                                  >
                                    {sz}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Form Opsi Transaksi */}
                    <div className="space-y-3 border-t border-slate-100 pt-3.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Nama pembeli (opsional)
                        </label>
                        <input
                          type="text"
                          value={posCustomerName}
                          onChange={(e) => setPosCustomerName(e.target.value)}
                          placeholder="Pembeli Langsung (POS)"
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-sky-400 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Diskon keranjang (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={discountPercent}
                          onChange={(e) =>
                            setDiscountPercent(Number(e.target.value))
                          }
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-sky-400 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600">
                          Metode pembayaran
                        </label>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-sky-400 focus:outline-none"
                        >
                          <option value="Tunai (Cash)">Tunai (Cash)</option>
                          <option value="QRIS">QRIS</option>
                          <option value="Transfer Bank">Transfer Bank</option>
                        </select>
                      </div>
                    </div>

                    {/* Ringkasan Harga */}
                    <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3.5 text-xs">
                      <div className="flex justify-between text-slate-500">
                        <span>Subtotal</span>
                        <span>{formatRupiah(posSubtotal)}</span>
                      </div>
                      <div className="flex justify-between text-slate-500">
                        <span>Diskon</span>
                        <span>- {formatRupiah(posDiscountAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between pt-2 text-sm font-extrabold text-slate-900">
                        <span>Total</span>
                        <span className="text-base text-sky-600">
                          {formatRupiah(posTotal)}
                        </span>
                      </div>
                    </div>

                    {posFeedback && (
                      <div
                        className={`mt-3 rounded-xl px-3 py-2 text-[11px] font-semibold ${
                          posFeedback.type === 'error'
                            ? 'bg-red-50 text-red-600'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {posFeedback.text}
                      </div>
                    )}

                    {/* Tombol Aksi */}
                    <div className="mt-4 space-y-2">
                      <button
                        type="button"
                        disabled={posCart.length === 0 || isPosPending}
                        onClick={handleSavePosTransaction}
                        className="w-full rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:bg-sky-300"
                      >
                        {isPosPending
                          ? 'Menyimpan...'
                          : 'Simpan transaksi'}
                      </button>

                      <button
                        type="button"
                        disabled={!lastReceipt}
                        onClick={() => setShowReceiptModal(true)}
                        className="w-full rounded-xl border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Cetak struk terakhir
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==========================================================
              TAB 4: LAPORAN & KELOLA PESANAN MASUK
             ========================================================== */}
          {activeTab === 'laporan' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                    Rekap & Verifikasi
                  </p>
                  <h1 className="mt-0.5 text-2xl font-extrabold text-slate-900">
                    Laporan & Pesanan Masuk
                  </h1>
                  <p className="mt-1 text-xs text-slate-500">
                    Verifikasi pembayaran mahasiswa per region, update status pengiriman, dan unduh laporan CSV.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-2 self-start rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-sky-600 sm:self-auto"
                >
                  Unduh Laporan CSV ↓
                </button>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
                <div className="flex flex-wrap gap-1.5">
                  {(['SEMUA', 'PENDING', 'LUNAS', 'SELESAI', 'BATAL'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setReportStatusFilter(st)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          reportStatusFilter === st
                            ? 'bg-sky-500 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>

                <input
                  type="text"
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder="Filter kode / nama / NPM..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-700 focus:border-sky-400 focus:outline-none sm:w-64"
                />
              </div>

              {/* List Pesanan */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-2xs">
                {filteredReportOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
                    Tidak ada pesanan pada filter ini.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredReportOrders.map((order) => {
                      const waUrl = formatWaLink(order.whatsapp);
                      return (
                        <div
                          key={order.id}
                          className="flex flex-col justify-between gap-4 py-5 lg:flex-row lg:items-center"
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
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${getStatusBadge(
                                  order.status
                                )}`}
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
                                  • <span className="font-medium">{item.productName}</span>{' '}
                                  ({item.size}) × {item.quantity} —{' '}
                                  <span className="font-semibold text-slate-800">
                                    {formatRupiah(item.price * item.quantity)}
                                  </span>
                                </p>
                              ))}
                              <p className="mt-1 font-extrabold text-sky-600">
                                Total Bayar: {formatRupiah(order.totalAmount)}{' '}
                                {order.paymentProof
                                  ? `(${order.paymentProof})`
                                  : ''}
                              </p>
                            </div>

                            {order.notes && (
                              <p className="text-[11px] text-slate-500">
                                Catatan: <span className="italic">{order.notes}</span>
                              </p>
                            )}

                            {waUrl && (
                              <div className="pt-1">
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline"
                                >
                                  Chat WA Pembeli ({order.whatsapp}) ↗
                                </a>
                              </div>
                            )}
                          </div>

                          {/* Ubah Status */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(['PENDING', 'LUNAS', 'SELESAI', 'BATAL'] as const).map(
                              (st) => (
                                <form key={st} action={updateOrderStatus}>
                                  <input
                                    type="hidden"
                                    name="id"
                                    value={order.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="status"
                                    value={st}
                                  />
                                  <button
                                    type="submit"
                                    disabled={order.status === st}
                                    className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                                      order.status === st
                                        ? 'cursor-default bg-sky-600 text-white'
                                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                </form>
                              )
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

      {/* MODAL STRUK TRANSAKSI POS */}
      {showReceiptModal && lastReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="border-b border-dashed border-slate-200 pb-4 text-center">
              <p className="text-sm font-extrabold text-slate-900">
                MERCH BEM FTI UG
              </p>
              <p className="text-[11px] text-slate-500">
                Kabinet Nalasakti Abadi • Universitas Gunadarma
              </p>
              <p className="mt-2 font-mono text-xs font-bold text-sky-600">
                {lastReceipt.orderCode}
              </p>
              <p className="text-[10px] text-slate-400">
                {lastReceipt.dateStr} • Kasir: {lastReceipt.cashierName}
              </p>
            </div>

            <div className="my-4 space-y-2 border-b border-dashed border-slate-200 pb-4 text-xs">
              {lastReceipt.items.map((item, idx) => (
                <div key={idx} className="flex justify-between">
                  <div>
                    <p className="font-semibold text-slate-800">{item.name}</p>
                    <p className="text-[11px] text-slate-400">
                      {item.size} × {item.quantity} @ {formatRupiah(item.price)}
                    </p>
                  </div>
                  <span className="font-bold text-slate-800">
                    {formatRupiah(item.price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span>{formatRupiah(lastReceipt.subtotal)}</span>
              </div>
              {lastReceipt.discountAmount > 0 && (
                <div className="flex justify-between text-slate-500">
                  <span>Diskon ({lastReceipt.discountPercent}%)</span>
                  <span>- {formatRupiah(lastReceipt.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 text-sm font-extrabold text-slate-900">
                <span>Total ({lastReceipt.paymentMethod})</span>
                <span className="text-sky-600">
                  {formatRupiah(lastReceipt.totalAmount)}
                </span>
              </div>
            </div>

            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-white hover:bg-sky-600"
              >
                Print Struk
              </button>
              <button
                type="button"
                onClick={() => setShowReceiptModal(false)}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}