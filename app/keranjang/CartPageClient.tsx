'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCart } from '../context/CartContext';
import { SessionUser } from '../components/NavbarClient';

const REGIONS = ['Depok', 'Karawaci', 'Kalimalang', 'Cengkareng'] as const;
type Region = (typeof REGIONS)[number];

const REGION_CODES: Record<Region, string> = {
  Depok: 'DPK',
  Karawaci: 'KRC',
  Kalimalang: 'KLM',
  Cengkareng: 'CGK',
};

const TEN_MINUTES_MS = 10 * 60 * 1000;

type OrderedItemSnapshot = {
  productId: number;
  name: string;
  size: string;
  quantity: number;
  price: number;
};

type CompletedOrderData = {
  orderCode: string;
  subtotalAmount: number;
  uniqueCode: number;
  totalAmount: number;
  expiresAt: string;
  qrCodeUrl: string;
  customerName: string;
  npm: string;
  kelas: string;
  whatsapp: string;
  region: string;
  items: OrderedItemSnapshot[];
};

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function generateOrderCode(npm: string, region: Region): string {
  const wibParts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).formatToParts(new Date());

  const day = wibParts.find((p) => p.type === 'day')?.value ?? '01';
  const month = wibParts.find((p) => p.type === 'month')?.value ?? '01';
  const year = wibParts.find((p) => p.type === 'year')?.value ?? '2026';

  const npmPrefix = npm.replace(/\D/g, '').slice(0, 3) || '000';
  const regionCode = REGION_CODES[region] ?? 'DPK';
  const uniqueSuffix = Math.floor(10 + Math.random() * 90);

  return `${day}${month}${year}-${npmPrefix}${regionCode}-${uniqueSuffix}`;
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

  const [completedOrder, setCompletedOrder] =
    useState<CompletedOrderData | null>(null);
  const [postCheckoutStep, setPostCheckoutStep] = useState<
    'QRIS' | 'RECEIPT' | 'EXPIRED'
  >('QRIS');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(600);
  const [qrDownloaded, setQrDownloaded] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);

  const [isClaiming, setIsClaiming] = useState(false);
  const [hasClaimed, setHasClaimed] = useState(false);
  const [claimError, setClaimError] = useState('');

  // Hitung mundur 10 menit akurat berdasarkan timestamp expiresAt
  useEffect(() => {
    if (!completedOrder || postCheckoutStep !== 'QRIS') return;

    const expiryMs = new Date(completedOrder.expiresAt).getTime();

    const updateTimer = () => {
      const diffSec = Math.ceil((expiryMs - Date.now()) / 1000);
      if (diffSec <= 0) {
        setRemainingSeconds(0);
        setPostCheckoutStep('EXPIRED');
        fetch(
          `/api/payment/status?orderCode=${encodeURIComponent(
            completedOrder.orderCode
          )}`,
          { cache: 'no-store' }
        ).catch(() => {});
      } else {
        setRemainingSeconds(diffSec);
      }
    };

    updateTimer();
    const timerId = window.setInterval(updateTimer, 1000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [completedOrder, postCheckoutStep]);

  // Cek status pembayaran ke server setiap 3 detik sampai LUNAS atau BATAL
  useEffect(() => {
    if (!completedOrder || postCheckoutStep !== 'QRIS') return;

    let cancelled = false;

    const checkPaymentStatus = async () => {
      try {
        const res = await fetch(
          `/api/payment/status?orderCode=${encodeURIComponent(
            completedOrder.orderCode
          )}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;

        if (data.status === 'LUNAS') {
          setPostCheckoutStep('RECEIPT');
        } else if (data.status === 'BATAL') {
          setRemainingSeconds(0);
          setPostCheckoutStep('EXPIRED');
        }
      } catch {
        // Abaikan gangguan jaringan sementara, cek ulang pada interval berikutnya
      }
    };

    const intervalId = window.setInterval(checkPaymentStatus, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [completedOrder, postCheckoutStep]);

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

    const generatedOrderCode = generateOrderCode(npm.trim(), region);

    const orderedItemsSnapshot: OrderedItemSnapshot[] = items.map((item) => ({
      productId: item.productId,
      name: item.name,
      size: item.size,
      quantity: item.quantity,
      price: item.price,
    }));

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/payment/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: generatedOrderCode,
          items,
          region,
          customerName: customerName.trim(),
          npm: npm.trim(),
          kelas: kelas.trim(),
          whatsapp: whatsapp.trim(),
          notes: notes.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal memproses pesanan.');
        return;
      }

      const fallbackExpiresAt = new Date(
        Date.now() + TEN_MINUTES_MS
      ).toISOString();

      clearCart();
      setRemainingSeconds(600);
      setQrDownloaded(false);
      setCopiedAmount(false);
      setHasClaimed(false);
      setClaimError('');
      setCompletedOrder({
        orderCode: data.orderCode || generatedOrderCode,
        subtotalAmount: data.subtotalAmount ?? subtotal,
        uniqueCode: data.uniqueCode ?? 0,
        totalAmount: data.totalAmount ?? subtotal,
        expiresAt: data.expiresAt || fallbackExpiresAt,
        qrCodeUrl: data.qrCodeUrl || '/images/qris-fti-legacy.jpeg',
        customerName: customerName.trim(),
        npm: npm.trim(),
        kelas: kelas.trim().toUpperCase(),
        whatsapp: whatsapp.trim(),
        region,
        items: orderedItemsSnapshot,
      });
      setPostCheckoutStep('QRIS');
    } catch {
      setErrorMsg('Terjadi gangguan jaringan. Silakan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // =========================================================================
  // LAYAR 1: KODE PESANAN, NOMINAL UNIK, QRIS GOPAY MERCHANT & KLAIM BAYAR
  // =========================================================================
  if (completedOrder && postCheckoutStep === 'QRIS') {
    const isUrgent = remainingSeconds <= 60;

    const handleDownloadQris = async () => {
      const fileName = `QRIS-FTI-LEGACY-${completedOrder.orderCode}.jpg`;
      try {
        const response = await fetch(completedOrder.qrCodeUrl);
        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
      } catch {
        window.open(completedOrder.qrCodeUrl, '_blank', 'noopener,noreferrer');
      }

      setQrDownloaded(true);
      window.setTimeout(() => setQrDownloaded(false), 3000);
    };

    const handleCopyAmount = async () => {
      try {
        await navigator.clipboard.writeText(String(completedOrder.totalAmount));
        setCopiedAmount(true);
        window.setTimeout(() => setCopiedAmount(false), 2500);
      } catch {
        // Abaikan jika clipboard diblokir browser
      }
    };

    const handleClaimPayment = async () => {
      setClaimError('');
      setIsClaiming(true);
      try {
        const res = await fetch('/api/payment/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderCode: completedOrder.orderCode }),
        });
        const data = await res.json();
        if (!res.ok) {
          setClaimError(data.error || 'Gagal mengirim konfirmasi pembayaran.');
          return;
        }
        if (data.status === 'LUNAS') {
          setPostCheckoutStep('RECEIPT');
          return;
        }
        setHasClaimed(true);
      } catch {
        setClaimError('Gagal menghubungi server. Coba tekan tombol lagi.');
      } finally {
        setIsClaiming(false);
      }
    };

    return (
      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        <div className="rounded-3xl border border-sky-100 bg-white p-6 text-center shadow-sm sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#071E3D]">
            Scan QRIS untuk Membayar
          </h1>

          {/* Banner Countdown 10 Menit */}
          <div
            className={`mt-4 flex items-center justify-between rounded-2xl border px-4 py-3 ${
              isUrgent
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <p className="text-left text-[11px] font-bold uppercase tracking-wide">
              Selesaikan Pembayaran Dalam
            </p>
            <span
              className={`rounded-xl px-3 py-1.5 font-mono text-base font-extrabold ${
                isUrgent
                  ? 'bg-red-600 text-white'
                  : 'bg-amber-500 text-white'
              }`}
            >
              {formatCountdown(remainingSeconds)}
            </span>
          </div>

          {/* Kode Pesanan & Nominal Transfer Unik */}
          <div className="mt-4 rounded-2xl border border-sky-100 bg-[#F3F9FD] p-4 text-left">
            <div className="flex items-center justify-between border-b border-sky-100 pb-2.5">
              <span className="text-[11px] text-slate-500">Kode Pesanan</span>
              <span className="font-mono text-xs font-extrabold text-[#071E3D]">
                #{completedOrder.orderCode}
              </span>
            </div>

            {completedOrder.uniqueCode > 0 && (
              <div className="mt-2.5 space-y-1 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal Produk</span>
                  <span>{formatRupiah(completedOrder.subtotalAmount)}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Kode Unik Verifikasi</span>
                  <span className="font-mono font-bold text-[#0F4C81]">
                    +{formatRupiah(completedOrder.uniqueCode)}
                  </span>
                </div>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5">
              <div>
                <p className="text-[10px] font-bold text-emerald-800 uppercase">
                  Transfer Tepat Hingga 3 Digit Terakhir
                </p>
                <p className="text-xl font-extrabold text-emerald-700">
                  {formatRupiah(completedOrder.totalAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyAmount}
                className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-700 transition hover:bg-emerald-600 hover:text-white"
              >
                {copiedAmount ? '✓ Tersalin' : 'Salin Nominal'}
              </button>
            </div>
          </div>

          {/* Poster QRIS & Tombol Unduh */}
          <div className="mt-5 flex flex-col items-center rounded-2xl border border-sky-200 bg-linear-to-b from-sky-50/60 to-white p-6">
            <span className="mb-3 rounded-md bg-[#0B2D52] px-3 py-1 text-[10px] font-extrabold tracking-wider text-white uppercase">
              QRIS • FTI LEGACY
            </span>

            <div className="w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
              <img
                src={completedOrder.qrCodeUrl}
                alt="QRIS FTI LEGACY"
                className="h-auto w-full rounded-xl object-contain"
              />
            </div>

            <button
              type="button"
              onClick={handleDownloadQris}
              className="mt-3 inline-flex w-64 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              {qrDownloaded ? '✓ QRIS Tersimpan' : 'Unduh Gambar QRIS'}
            </button>

            <p className="mt-2.5 max-w-xs text-[11px] leading-relaxed text-slate-500">
              Scan menggunakan <strong>GoPay, BRImo, DANA, OVO, ShopeePay, BCA</strong>, atau m-banking apa saja sesuai nominal di atas.
            </p>
          </div>

          {/* Tombol Klaim Sudah Bayar -> Kirim Link 1-Klik ke WhatsApp Admin */}
          <div className="mt-5">
            {claimError && (
              <div className="mb-3 rounded-xl bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                {claimError}
              </div>
            )}

            {hasClaimed ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                <p className="text-xs font-extrabold text-emerald-800">
                  ✓ Konfirmasi Pembayaran Terkirim ke Admin!
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-emerald-700">
                  Sistem sedang menunggu verifikasi masuk. Jangan tutup halaman ini—layar akan otomatis beralih ke bukti <strong>LUNAS</strong> dalam beberapa detik.
                </p>
                <button
                  type="button"
                  disabled={isClaiming}
                  onClick={handleClaimPayment}
                  className="mt-2.5 text-[11px] font-bold text-[#0F4C81] underline hover:text-[#071E3D]"
                >
                  {isClaiming ? 'Mengirim ulang...' : 'Kirim ulang notifikasi konfirmasi'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isClaiming}
                onClick={handleClaimPayment}
                className="w-full rounded-2xl bg-emerald-600 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {isClaiming
                  ? 'Mengirim Konfirmasi ke Admin...'
                  : '✓ Saya Sudah Bayar'}
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  // =========================================================================
  // LAYAR KEDALUWARSA: WAKTU 10 MENIT HABIS
  // =========================================================================
  if (completedOrder && postCheckoutStep === 'EXPIRED') {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        <div className="rounded-3xl border border-red-100 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-xl font-extrabold text-red-600">
            !
          </div>

          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#071E3D]">
            Waktu Pembayaran Habis
          </h1>

          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-600">
            Batas waktu <strong>10 menit</strong> untuk pesanan{' '}
            <span className="font-mono font-bold text-[#071E3D]">
              #{completedOrder.orderCode}
            </span>{' '}
            telah berakhir. Pesanan otomatis dibatalkan dan stok produk telah
            dikembalikan ke katalog.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <Link
              href="/#katalog"
              className="rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-3 text-center text-xs font-extrabold text-white shadow-xs transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950"
            >
              Pesan Ulang di Katalog
            </Link>
            <Link
              href="/pesanan"
              className="rounded-xl border border-slate-200 bg-white py-3 text-center text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Lihat Riwayat Pesanan
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // =========================================================================
  // LAYAR 2: BUKTI PESANAN SETELAH PEMBAYARAN QRIS LUNAS
  // =========================================================================
  if (completedOrder && postCheckoutStep === 'RECEIPT') {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-sm">
          {/* Header Identitas Resmi Universitas Gunadarma & BEM FTI UG */}
          <div className="bg-linear-to-r from-[#061A35] via-[#0B2D52] to-[#0F4C81] px-6 py-5 text-white sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/10 text-cyan-300">
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.8}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 14l9-5-9-5-9 5 9 5z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z"
                    />
                  </svg>
                </div>
                <div>
                  <p className="text-[10px] font-bold tracking-widest text-cyan-300 uppercase">
                    Universitas Gunadarma • BEM FTI
                  </p>
                  <p className="text-sm font-extrabold tracking-tight text-white">
                    FTI LEGACY Official Store
                  </p>
                  <p className="text-[11px] text-sky-200/80">
                    Kabinet Nalasakti Abadi 2026/2027
                  </p>
                </div>
              </div>

              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-1 text-[11px] font-extrabold text-emerald-200">
                ✓ PEMBAYARAN LUNAS
              </span>
            </div>
          </div>

          {/* Isi Bukti Pesanan */}
          <div className="p-6 sm:p-8">
            <div className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-xl font-extrabold text-emerald-700">
                ✓
              </div>

              <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#071E3D]">
                Terima Kasih Sudah Berbelanja!
              </h1>

              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
                Halo{' '}
                <strong className="text-[#071E3D]">
                  {completedOrder.customerName}
                </strong>
                , pesanan produk Anda telah tercatat dan{' '}
                <strong className="text-[#0F4C81]">
                  akan segera kami siapkan
                </strong>{' '}
                untuk pengambilan di{' '}
                <strong className="text-[#071E3D]">
                  Region {completedOrder.region}
                </strong>
                .
              </p>
            </div>

            {/* Rincian Produk */}
            <div className="mt-6 rounded-2xl border border-sky-100 bg-[#F3F9FD]/70 p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-sky-100 pb-3">
                <span className="text-xs font-extrabold text-[#071E3D]">
                  Rincian Produk Anda
                </span>
                <span className="font-mono text-xs font-bold text-[#0F4C81]">
                  #{completedOrder.orderCode}
                </span>
              </div>

              <div className="divide-y divide-sky-100/80 py-1">
                {completedOrder.items.map((item, idx) => (
                  <div
                    key={`${item.productId}-${item.size}-${idx}`}
                    className="flex items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#071E3D]">{item.name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Ukuran / Varian:{' '}
                        <span className="font-semibold text-slate-700">
                          {item.size}
                        </span>{' '}
                        • Jumlah: {item.quantity} pcs
                      </p>
                    </div>
                    <p className="shrink-0 font-extrabold text-[#071E3D]">
                      {formatRupiah(item.price * item.quantity)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-sky-200/70 pt-3">
                <span className="text-xs font-bold text-slate-600">
                  Total Dibayar (QRIS)
                </span>
                <span className="text-base font-extrabold text-emerald-600">
                  {formatRupiah(completedOrder.totalAmount)}
                </span>
              </div>
            </div>

            {/* Detail Identitas Mahasiswa */}
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase">
                  Nama &amp; NPM
                </p>
                <p className="mt-0.5 font-bold text-slate-800">
                  {completedOrder.customerName}
                </p>
                <p className="text-[11px] text-slate-500">
                  {completedOrder.npm} ({completedOrder.kelas})
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold text-slate-400 uppercase">
                  Region Kampus
                </p>
                <p className="mt-0.5 font-bold text-[#0F4C81]">
                  Region {completedOrder.region}
                </p>
                <p className="text-[11px] text-slate-500">
                  Universitas Gunadarma
                </p>
              </div>
            </div>

            {/* Tombol Navigasi Akhir */}
            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Link
                href="/pesanan"
                className="rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-3 text-center text-xs font-extrabold text-white shadow-xs transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950"
              >
                Lihat Pesanan Saya
              </Link>
              <Link
                href="/#katalog"
                className="rounded-xl border border-slate-200 bg-white py-3 text-center text-xs font-bold text-slate-700 transition hover:bg-slate-50"
              >
                Kembali ke Katalog
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // =========================================================================
  // TAMPILAN UTAMA KERANJANG BELANJA
  // =========================================================================
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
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
                  ? 'Menyiapkan QRIS...'
                  : 'Checkout & Scan QRIS →'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}