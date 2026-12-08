'use client';

import React, { useState } from 'react';

interface QrisPaymentModalProps {
  orderCode: string;
  totalAmount: number;
  customerName: string;
  onSuccess: () => void;
}

const BRI_ACCOUNT_NUMBER = '027801015717531';

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

export default function QrisPaymentModal({
  orderCode,
  totalAmount,
  customerName,
  onSuccess,
}: QrisPaymentModalProps) {
  const [method, setMethod] = useState<'QRIS' | 'DEBIT_BRI'>('QRIS');
  const [senderName, setSenderName] = useState<string>(customerName || '');
  const [copied, setCopied] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handleCopyRekening = async () => {
    try {
      await navigator.clipboard.writeText(BRI_ACCOUNT_NUMBER);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanSender = senderName.trim();
    if (!cleanSender) {
      setErrorMsg('Masukkan nama pengirim / akun pembayaran terlebih dahulu.');
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    const paymentMethodLabel =
      method === 'QRIS'
        ? `QRIS GoPay Merchant (a.n. ${cleanSender})`
        : `Debit / Transfer BRI ${BRI_ACCOUNT_NUMBER} (a.n. ${cleanSender})`;

    try {
      const res = await fetch('/api/payment/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode,
          paymentMethod: paymentMethodLabel,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengonfirmasi pembayaran.');
        setIsSubmitting(false);
        return;
      }

      onSuccess();
    } catch {
      setErrorMsg('Terjadi gangguan koneksi. Silakan coba lagi.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-4 backdrop-blur-xs">
      <div className="relative my-8 w-full max-w-md rounded-3xl border border-sky-100 bg-white p-6 shadow-2xl">
        {/* Header */}
        <div className="border-b border-slate-100 pb-3.5">
          <span className="text-[11px] font-bold tracking-wider text-sky-600 uppercase">
            Pembayaran Resmi FTI LEGACY
          </span>
          <h3 className="mt-0.5 text-lg font-extrabold text-[#071E3D]">
            Selesaikan Pembayaran
          </h3>
        </div>

        {/* Ringkasan Tagihan */}
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-sky-100 bg-[#F3F9FD] p-3.5">
          <div>
            <p className="text-[11px] text-slate-500">Kode Pesanan</p>
            <p className="font-mono text-xs font-extrabold text-[#071E3D]">
              {orderCode}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">Total Tagihan</p>
            <p className="text-lg font-extrabold text-emerald-600">
              {formatRupiah(totalAmount)}
            </p>
          </div>
        </div>

        {/* Pilihan Metode Pembayaran */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMethod('QRIS')}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              method === 'QRIS'
                ? 'bg-[#0B2D52] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            QRIS (GoPay / OVO / dll)
          </button>
          <button
            type="button"
            onClick={() => setMethod('DEBIT_BRI')}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              method === 'DEBIT_BRI'
                ? 'bg-[#0B2D52] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Debit / Transfer BRI
          </button>
        </div>

        {/* Konten Tab QRIS */}
        {method === 'QRIS' ? (
          <div className="mt-4 flex flex-col items-center text-center">
            <div className="w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
              <img
                src="/images/qris-fti-legacy.jpeg"
                alt="QRIS GoPay Merchant FTI LEGACY"
                className="h-auto w-full rounded-xl object-contain"
              />
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
              Scan QRIS <strong>FTI LEGACY</strong> menggunakan{' '}
              <strong>GoPay, OVO, DANA, ShopeePay, BRImo, BCA Mobile, Livin&apos;, atau BNI</strong>{' '}
              sebesar <strong className="text-[#071E3D]">{formatRupiah(totalAmount)}</strong>.
            </p>

            <a
              href="/images/qris-fti-legacy.jpeg"
              download={`QRIS-FTI-LEGACY-${orderCode}.jpeg`}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-[#0F4C81] hover:bg-sky-100"
            >
              ⬇ Simpan Gambar QRIS
            </a>
          </div>
        ) : (
          /* Konten Tab Debit / Transfer BRI */
          <div className="mt-4 space-y-3">
            <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="rounded-md bg-[#00529C] px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                  BANK BRI
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  Debit / ATM / M-Banking
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white px-3.5 py-2.5">
                <div>
                  <p className="text-[10px] font-medium text-slate-400">
                    Nomor Rekening BRI
                  </p>
                  <p className="font-mono text-base font-extrabold tracking-wide text-[#071E3D]">
                    {BRI_ACCOUNT_NUMBER}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyRekening}
                  className="rounded-lg bg-sky-100 px-3 py-1.5 text-xs font-bold text-[#0F4C81] transition hover:bg-sky-200"
                >
                  {copied ? '✓ Tersalin' : 'Salin'}
                </button>
              </div>

              <div className="mt-3 space-y-1 text-xs text-slate-700">
                <p>
                  Atas Nama: <strong>Dhiki Delakusa (FTI LEGACY)</strong>
                </p>
                <p>
                  Nominal Transfer:{' '}
                  <strong className="text-emerald-700">
                    {formatRupiah(totalAmount)}
                  </strong>
                </p>
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500">
              *Dapat dibayar melalui kartu Debit/ATM BRI, BRImo, maupun transfer dari bank lain (BCA, Mandiri, BNI, dll) ke nomor rekening BRI di atas.
            </p>
          </div>
        )}

        {/* Form Konfirmasi Lunas */}
        <form
          onSubmit={handleConfirm}
          className="mt-4 space-y-3 border-t border-slate-100 pt-4"
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-[#071E3D]">
              Nama Pengirim / Akun Pembayaran *
            </label>
            <input
              type="text"
              required
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Contoh: Dhiki Delakusa"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-3 text-xs font-extrabold text-white shadow-sm transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950 disabled:opacity-50"
          >
            {isSubmitting
              ? 'Memverifikasi Pembayaran...'
              : 'Saya Sudah Bayar (Konfirmasi Lunas)'}
          </button>
        </form>
      </div>
    </div>
  );
}