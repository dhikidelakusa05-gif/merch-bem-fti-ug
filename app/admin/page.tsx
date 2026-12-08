import Link from 'next/link';
import { getDashboardAnalytics } from '@/lib/analytics';
import MonthlySalesChart from '@/app/components/admin/MonthlySalesChart';

function formatRupiah(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatDateID(date: Date) {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export default async function AdminDashboardPage() {
  const data = await getDashboardAnalytics();

  const todayHeader = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
            RINGKASAN TOKO
          </p>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">
            Pantau performa penjualan dan aktivitas merchandise BEM FTI UG.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 shadow-xs">
          {todayHeader}
        </div>
      </div>

      {/* Baris 1: Dua Kartu Utama Pendapatan (Keseluruhan vs Bulanan) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-600 to-blue-500 p-6 text-white shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-blue-100">
              Total Pendapatan Keseluruhan
            </span>
            <span className="rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white">
              Semua Periode
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight">
            {formatRupiah(data.overallRevenue)}
          </p>
          <p className="mt-2 text-xs text-blue-100">
            <strong className="font-semibold text-white">
              {data.overallPaidCount} pesanan lunas tercatat
            </strong>
            {data.overallReturCount > 0 && ` • ${data.overallReturCount} retur dikurangi`}
          </p>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-br from-slate-900 to-slate-800 p-6 text-white shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-300">
              Total Pendapatan Bulanan
            </span>
            <span className="rounded-lg bg-blue-500/20 px-2.5 py-1 text-[11px] font-semibold text-blue-300">
              {data.currentMonthLabel}
            </span>
          </div>
          <p className="mt-3 text-3xl font-extrabold tracking-tight">
            {formatRupiah(data.monthlyRevenue)}
          </p>
          <p className="mt-2 text-xs text-slate-300">
            <strong className="font-semibold text-white">
              {data.monthlyPaidCount} pesanan lunas tercatat
            </strong>{' '}
            bulan ini
            {data.monthlyReturCount > 0 && ` • ${data.monthlyReturCount} retur`}
          </p>
        </div>
      </div>

      {/* Baris 2: Kartu Operasional */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Total produk</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{data.totalProducts}</p>
          <p className="mt-1 text-xs text-slate-500">
            {data.readyStockCount} Ready Stock •{' '}
            <span className={data.outOfStockCount > 0 ? 'font-semibold text-rose-600' : ''}>
              {data.outOfStockCount} Stok Habis (0)
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Stok menipis & habis</p>
            {data.outOfStockCount > 0 && (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                {data.outOfStockCount} Habis
              </span>
            )}
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{data.lowStockCount}</p>
          <p className="mt-1 text-xs text-slate-500">
            Item Ready Stock 1–10 pcs ({data.outOfStockCount} item stok 0)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Rata-rata pesanan</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {formatRupiah(data.averageOrderValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Dihitung dari pesanan lunas bersih
          </p>
        </div>
      </div>

      {/* Baris 3: Grafik Penjualan Bulanan & Produk Terlaris */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <MonthlySalesChart data={data.monthlyChart} />
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Produk terlaris</h2>
              <p className="text-xs text-slate-500">Berdasarkan jumlah terjual</p>
            </div>
            <Link
              href="/admin/produk"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Produk ↗
            </Link>
          </div>

          <div className="mt-5 space-y-4">
            {data.bestSellers.map((item, idx) => (
              <div key={item.productId} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{item.name}</p>
                    <p className="text-xs text-slate-400">{item.soldCount} terjual</p>
                  </div>
                </div>
                <span className="text-sm font-bold text-slate-900">
                  {formatRupiah(item.totalRevenue)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Baris 4: Pesanan Terbaru */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Pesanan terbaru</h2>
            <p className="text-xs text-slate-500">Aktivitas pembelian mahasiswa terkini</p>
          </div>
          <Link
            href="/admin/laporan"
            className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Lihat semua →
          </Link>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase">
                <th className="py-3">Kode</th>
                <th className="py-3">Produk & Pembeli</th>
                <th className="py-3">Region / Jalur</th>
                <th className="py-3">Tanggal</th>
                <th className="py-3">Status</th>
                <th className="py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.latestOrders.map((order) => {
                const firstItem = order.items[0];
                const extraCount = order.items.length - 1;
                return (
                  <tr key={order.id}>
                    <td className="py-3.5 font-semibold text-blue-600">{order.orderCode}</td>
                    <td className="py-3.5">
                      <p className="font-semibold text-slate-800">
                        {firstItem?.productName ?? 'Merchandise'}
                        {extraCount > 0 ? ` (+${extraCount} item)` : ''}
                      </p>
                      <p className="text-xs text-slate-400">
                        {order.customerName} ({order.npm})
                      </p>
                    </td>
                    <td className="py-3.5 text-slate-600">{order.deliveryMethod}</td>
                    <td className="py-3.5 text-slate-600">{formatDateID(order.createdAt)}</td>
                    <td className="py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          order.status === 'LUNAS'
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-rose-50 text-rose-600'
                        }`}
                      >
                        {order.status}
                      </span>
                    </td>
                    <td className="py-3.5 text-right font-bold text-slate-900">
                      {formatRupiah(order.totalAmount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}