'use client';

import { useMemo, useState, useTransition } from 'react';
import { markOrderAsRetur } from '@/lib/analytics';

interface SerializedOrder {
  id: number;
  orderCode: string;
  customerName: string;
  npm: string;
  kelas: string;
  whatsapp: string;
  deliveryMethod: string;
  status: 'LUNAS' | 'RETUR';
  totalAmount: number;
  createdAtISO: string;
  year: number;
  month: number;
  items: {
    id: number;
    productName: string;
    size: string | null;
    quantity: number;
    price: number;
  }[];
}

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function formatRupiah(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function MonthlyReportClient({
  orders,
  currentYear,
  currentMonth,
}: {
  orders: SerializedOrder[];
  currentYear: number;
  currentMonth: number;
}) {
  const [selectedPeriod, setSelectedPeriod] = useState(`${currentYear}-${currentMonth}`);
  const [searchQuery, setSearchQuery] = useState('');
  const [isPending, startTransition] = useTransition();

  const periodOptions = useMemo(() => {
    const map = new Map<string, { year: number; month: number; label: string }>();
    map.set(`${currentYear}-${currentMonth}`, {
      year: currentYear,
      month: currentMonth,
      label: `${NAMA_BULAN[currentMonth]} ${currentYear} (Berjalan)`,
    });

    for (const o of orders) {
      const key = `${o.year}-${o.month}`;
      if (!map.has(key)) {
        map.set(key, {
          year: o.year,
          month: o.month,
          label: `${NAMA_BULAN[o.month]} ${o.year}`,
        });
      }
    }

    return Array.from(map.entries())
      .sort((a, b) => b[1].year - a[1].year || b[1].month - a[1].month)
      .map(([key, val]) => ({ key, ...val }));
  }, [orders, currentYear, currentMonth]);

  const [selYear, selMonth] = selectedPeriod.split('-').map(Number);

  const isMonthCompleted =
    selYear < currentYear || (selYear === currentYear && selMonth < currentMonth);

  const unlockMonth = selMonth === 11 ? 0 : selMonth + 1;
  const unlockYear = selMonth === 11 ? selYear + 1 : selYear;
  const unlockLabel = `1 ${NAMA_BULAN[unlockMonth].slice(0, 3)} ${unlockYear}`;

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.year !== selYear || o.month !== selMonth) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.npm.toLowerCase().includes(q)
      );
    });
  }, [orders, selYear, selMonth, searchQuery]);

  const paidOrders = filteredOrders.filter((o) => o.status === 'LUNAS');
  const returOrders = filteredOrders.filter((o) => o.status === 'RETUR');
  const monthlyNetRevenue = paidOrders.reduce((sum, o) => sum + o.totalAmount, 0);

  const handleDownloadCsv = () => {
    if (!isMonthCompleted) return;
    window.location.href = `/api/reports/csv?year=${selYear}&month=${selMonth}`;
  };

  const handleRetur = (orderId: number, orderCode: string) => {
    const ok = window.confirm(
      `Tandai pesanan ${orderCode} sebagai RETUR? Pendapatan akan otomatis dikurangi dan stok produk dikembalikan.`
    );
    if (!ok) return;
    startTransition(async () => {
      await markOrderAsRetur(orderId);
    });
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            REKAP TRANSAKSI BULANAN
          </p>
          <h1 className="text-2xl font-bold text-slate-900">Laporan & Pesanan Masuk</h1>
          <p className="text-sm text-slate-500">
            Pantau detail transaksi per bulan. Laporan CSV ke Excel otomatis terbuka setelah
            data 1 bulan penuh terkumpul.
          </p>
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={!isMonthCompleted}
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold shadow-xs transition ${
              isMonthCompleted
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
            }`}
          >
            {isMonthCompleted
              ? `Unduh Laporan CSV (${NAMA_BULAN[selMonth]} ${selYear}) ↓`
              : `Unduh Laporan CSV Terkunci 🔒`}
          </button>
          {!isMonthCompleted && (
            <span className="text-[11px] font-medium text-amber-600">
              Menunggu 1 bulan penuh • Terbuka otomatis {unlockLabel}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800 outline-none focus:border-blue-500"
          >
            {periodOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>

          <span className="text-slate-600">
            Pesanan Lunas:{' '}
            <strong className="text-emerald-600">{paidOrders.length} transaksi</strong>
          </span>
          <span className="text-slate-600">
            Pendapatan Bulan Ini:{' '}
            <strong className="text-slate-900">{formatRupiah(monthlyNetRevenue)}</strong>
          </span>
          {returOrders.length > 0 && (
            <span className="text-rose-600">
              Retur: <strong>{returOrders.length}</strong>
            </span>
          )}
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter kode / nama / NPM..."
          className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-700 outline-none focus:border-blue-500 sm:w-64"
        />
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        {filteredOrders.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400">
            Belum ada transaksi pada periode {NAMA_BULAN[selMonth]} {selYear}.
          </p>
        ) : (
          filteredOrders.map((order) => {
            const formattedDate = new Intl.DateTimeFormat('id-ID', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              timeZone: 'Asia/Jakarta',
            }).format(new Date(order.createdAtISO));

            return (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 last:border-b-0 last:pb-0"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-blue-600">{order.orderCode}</span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {order.deliveryMethod}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        order.status === 'LUNAS'
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-rose-50 text-rose-600'
                      }`}
                    >
                      {order.status}
                    </span>
                    <span className="text-xs text-slate-400">• {formattedDate}</span>
                  </div>

                  <p className="text-xs font-semibold text-slate-800">
                    {order.customerName}{' '}
                    <span className="font-normal text-slate-400">
                      ({order.npm} • {order.kelas})
                    </span>
                  </p>

                  <div className="space-y-0.5 text-xs text-slate-600">
                    {order.items.map((item) => (
                      <p key={item.id}>
                        • {item.productName} {item.size ? `(${item.size})` : ''} ×{' '}
                        {item.quantity} —{' '}
                        <strong className="text-slate-800">
                          {formatRupiah(item.price * item.quantity)}
                        </strong>
                      </p>
                    ))}
                  </div>

                  <p
                    className={`pt-0.5 text-xs font-bold ${
                      order.status === 'RETUR'
                        ? 'text-rose-600 line-through'
                        : 'text-blue-600'
                    }`}
                  >
                    Total Bayar: {formatRupiah(order.totalAmount)} (QRIS GoPay Merchant)
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {order.status === 'LUNAS' && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRetur(order.id, order.orderCode)}
                      className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                    >
                      Retur Pesanan
                    </button>
                  )}

                  <a
                    href={`https://wa.me/${order.whatsapp.replace(/^0/, '62')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    Chat WA Pembeli ({order.whatsapp}) ↗
                  </a>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}