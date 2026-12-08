'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCart } from '../context/CartContext';
import { SessionUser } from '../components/NavbarClient';

const REGIONS = ['Depok', 'Karawaci', 'Kalimalang', 'Cengkareng'] as const;
type Region = (typeof REGIONS)[number];

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

export default function CartPageClient({ user }: { user: SessionUser }) {
  const {
    items,
    totalItems,
    subtotal,
    updateQuantity,
    removeFromCart,
    clearCart,
  } = useCart();

  const [region, setRegion] = useState<Region>('Depok');
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [npm, setNpm] = useState(user?.npm || '');
  const [kelas, setKelas] = useState(user?.kelas || '');
  const [whatsapp, setWhatsapp] = useState(user?.whatsapp || '');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [completedOrder, setCompletedOrder] = useState<{
    orderCode: string;
    totalAmount: number;
    customerName: string;
    region: string;
  } | null>(null);

  const handleCheckout = async () => {
    setErrorMsg('');

    if (
      !customerName.trim() ||
      !npm.trim() ||
      !kelas.trim() ||
      !whatsapp.trim()
    ) {
      setErrorMsg(
        'Lengkapi Nama, NPM, Kelas, dan No. WhatsApp terlebih dahulu.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/payment/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items,
          region,
          customerName: customerName.trim(),
          npm: npm.trim(),
          kelas: kelas.trim(),
          whatsapp: whatsapp.trim(),
          notes: notes.trim(),
          paymentMethod: 'QRIS GoPay Merchant',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal memproses pesanan.');
        return;
      }

      clearCart();
      setCompletedOrder({
        orderCode: data.orderCode,
        totalAmount: data.totalAmount,
        customerName: customerName.trim(),
        region,
      });
    } catch {
      setErrorMsg('Terjadi gangguan jaringan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // TAMPILAN LANGSUNG SETELAH CHECKOUT: TERIMA KASIH + QRIS
  if (completedOrder) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        <div className="rounded-3xl border border-sky-100 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-xl font-extrabold text-emerald-700">
            ✓
          </div>

          <span className="mt-4 inline-block rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
            Pesanan Tercatat • Region {completedOrder.region}
          </span>

          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#071E3D]">
            Terima Kasih Sudah Berbelanja!
          </h1>

          <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
            Data pesanan atas nama{' '}
            <strong className="text-slate-700">
              {completedOrder.customerName}
            </strong>{' '}
            sudah masuk ke sistem admin. Silakan langsung scan{' '}
            <strong className="text-slate-700">QRIS FTI LEGACY</strong> di bawah
            ini sesuai nominal tagihan.
          </p>

          {/* Info Kode & Total Tagihan */}
          <div className="mt-5 flex items-center justify-between rounded-2xl border border-sky-100 bg-[#F3F9FD] px-4 py-3 text-left">
            <div>
              <p className="text-[11px] text-slate-500">Kode Pesanan</p>
              <p className="font-mono text-sm font-extrabold text-[#071E3D]">
                #{completedOrder.orderCode}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-500">Total Scan QRIS</p>
              <p className="text-lg font-extrabold text-emerald-600">
                {formatRupiah(completedOrder.totalAmount)}
              </p>
            </div>
          </div>

          {/* Kartu QRIS Langsung */}
          <div className="mt-5 flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-4">
            <div className="w-60 overflow-hidden rounded-xl border border-slate-100">
              <img
                src="/images/qris-fti-legacy.jpeg"
                alt="QRIS Resmi FTI LEGACY"
                className="h-auto w-full object-contain"
              />
            </div>

            <a
              href="/images/qris-fti-legacy.jpeg"
              download={`QRIS-FTI-LEGACY-${completedOrder.orderCode}.jpeg`}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-bold text-[#0F4C81] transition hover:bg-sky-100"
            >
              ⬇ Simpan Gambar QRIS
            </a>
          </div>

          {/* Tombol Navigasi Selesai */}
          <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Link
              href="/pesanan"
              className="rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-3 text-xs font-extrabold text-white shadow-xs transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950"
            >
              Lihat Pesanan Saya
            </Link>
            <Link
              href="/#katalog"
              className="rounded-xl border border-slate-200 bg-white py-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Kembali ke Katalog
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Header Atas */}
      <div className="mb-6 flex items-end justify-between">
        <div>
          <Link
            href="/#katalog"
            className="text-xs font-medium text-slate-500 hover:text-[#0F4C81]"
          >
            ← Lanjut Belanja
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#071E3D] sm:text-3xl">
            Keranjang Belanja
          </h1>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-medium text-slate-400 hover:text-red-600"
          >
            🗑 Kosongkan Keranjang
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sky-200 bg-white p-14 text-center">
          <p className="text-base font-bold text-[#071E3D]">
            Keranjang belanja Anda masih kosong
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Pilih merchandise resmi Kabinet Nalasakti Abadi di katalog untuk
            mulai memesan.
          </p>
          <Link
            href="/#katalog"
            className="mt-5 inline-block rounded-xl bg-linear-to-r from-[#0B2D52] to-sky-600 px-6 py-2.5 text-xs font-bold text-white hover:from-[#071E3D] hover:to-sky-500"
          >
            Lihat Katalog Produk
          </Link>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-12">
          {/* Kolom Kiri (7 kolom): Daftar Produk + Identitas Mahasiswa */}
          <div className="space-y-6 lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-sky-50 px-6 py-4">
                <p className="text-sm font-bold text-[#071E3D]">
                  🛍 Daftar Produk
                </p>
                <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-[#0F4C81]">
                  {totalItems} item
                </span>
              </div>

              <div className="divide-y divide-sky-50">
                {items.map((item) => {
                  const maxAllowed = item.isPreOrder ? 50 : item.stock;
                  const hasImage =
                    Boolean(item.imageUrl) &&
                    item.imageUrl !== '/images/placeholder.jpg';

                  return (
                    <div
                      key={`${item.productId}-${item.size}`}
                      className="flex gap-4 p-6"
                    >
                      {hasImage ? (
                        <img
                          src={item.imageUrl!}
                          alt={item.name}
                          className="h-20 w-20 shrink-0 rounded-xl object-cover"
                        />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-linear-to-tr from-sky-50 to-cyan-100/70 p-2 text-center text-[10px] font-extrabold text-[#0F4C81] uppercase">
                          {item.category}
                        </div>
                      )}

                      <div className="flex flex-1 flex-col justify-between">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-[#071E3D]">
                              {item.name}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Ukuran / Varian:{' '}
                              <span className="font-semibold text-slate-700">
                                {item.size}
                              </span>{' '}
                              • {formatRupiah(item.price)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              removeFromCart(item.productId, item.size)
                            }
                            className="text-slate-400 hover:text-red-600"
                            title="Hapus item"
                          >
                            🗑
                          </button>
                        </div>

                        <div className="mt-4 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateQuantity(
                                  item.productId,
                                  item.size,
                                  item.quantity - 1
                                )
                              }
                              className="h-8 w-8 rounded-lg border border-sky-100 font-bold text-slate-700 hover:bg-sky-50"
                            >
                              -
                            </button>
                            <span className="w-7 text-center text-xs font-bold text-[#071E3D]">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateQuantity(
                                  item.productId,
                                  item.size,
                                  Math.min(maxAllowed, item.quantity + 1)
                                )
                              }
                              className="h-8 w-8 rounded-lg border border-sky-100 font-bold text-slate-700 hover:bg-sky-50"
                            >
                              +
                            </button>
                          </div>

                          <p className="text-sm font-extrabold text-[#071E3D]">
                            {formatRupiah(item.price * item.quantity)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Form Identitas Mahasiswa & Region */}
            <div className="rounded-2xl border border-sky-100 bg-white p-6 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#071E3D]">
                  Data Pemesan &amp; Region Kampus
                </h2>
                {!user && (
                  <Link
                    href="/login"
                    className="text-xs font-semibold text-sky-600 hover:underline"
                  >
                    Masuk untuk isi otomatis →
                  </Link>
                )}
              </div>

              <div className="mt-4 space-y-3.5">
                {/* Tab 4 Region */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Pilih Region *
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-sky-50 p-1 sm:grid-cols-4">
                    {REGIONS.map((reg) => (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => setRegion(reg)}
                        className={`rounded-lg py-2 text-xs font-bold transition ${
                          region === reg
                            ? 'bg-[#0B2D52] text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white hover:text-[#071E3D]'
                        }`}
                      >
                        {reg}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Nama Lengkap *
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Dhiki Delakusa"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      NPM *
                    </label>
                    <input
                      type="text"
                      value={npm}
                      onChange={(e) => setNpm(e.target.value)}
                      placeholder="50424xxx"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Kelas *
                    </label>
                    <input
                      type="text"
                      value={kelas}
                      onChange={(e) => setKelas(e.target.value)}
                      placeholder="2IA01"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      No. WhatsApp *
                    </label>
                    <input
                      type="tel"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Request ukuran / catatan tambahan"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Kolom Kanan (5 kolom): Ringkasan Belanja */}
          <div className="lg:col-span-5">
            <div className="sticky top-24 rounded-2xl border border-sky-100 bg-white p-6 shadow-xs">
              <h2 className="text-base font-extrabold text-[#071E3D]">
                Ringkasan Belanja
              </h2>

              <div className="mt-4 space-y-2.5 border-b border-sky-50 pb-4 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal ({totalItems} item)</span>
                  <span className="font-semibold text-[#071E3D]">
                    {formatRupiah(subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Region Pengambilan</span>
                  <span className="font-bold text-[#0F4C81]">{region}</span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#071E3D]">
                  Total
                </span>
                <span className="text-xl font-extrabold text-[#071E3D]">
                  {formatRupiah(subtotal)}
                </span>
              </div>

              {errorMsg && (
                <div className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCheckout}
                className="mt-5 w-full rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-3.5 text-xs font-extrabold text-white shadow-sm transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950 disabled:opacity-50"
              >
                {isSubmitting
                  ? 'Menyimpan Pesanan...'
                  : 'Checkout & Scan QRIS →'}
              </button>

              <p className="mt-3 text-center text-[11px] text-slate-400">
                Pembayaran langsung via QRIS GoPay Merchant FTI LEGACY
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}