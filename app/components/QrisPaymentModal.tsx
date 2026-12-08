'use client';

import React, { useState } from 'react';

export interface CheckoutPayload {
  items: {
    productId: number;
    name: string;
    price: number;
    size: string;
    quantity: number;
  }[];
  region: string;
  customerName: string;
  npm: string;
  kelas: string;
  whatsapp: string;
  notes: string;
}

interface QrisPaymentModalProps {
  checkoutData: CheckoutPayload;
  totalAmount: number;
  onClose: () => void;
  onSuccess: () => void;
}

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

export default function QrisPaymentModal({
  checkoutData,
  totalAmount,
  onClose,
  onSuccess,
}: QrisPaymentModalProps) {
  const [channel, setChannel] = useState<'EWALLET' | 'DEBIT'>('EWALLET');
  const [accountNumber, setAccountNumber] = useState<string>('');
  const [senderName, setSenderName] = useState<string>(
    checkoutData.customerName || ''
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanSender = senderName.trim();
    const cleanAccNum = accountNumber.replace(/\D/g, '');

    if (!cleanSender) {
      setErrorMsg('Masukkan nama pengirim terlebih dahulu.');
      return;
    }

    if (channel === 'DEBIT' && cleanAccNum.length < 6) {
      setErrorMsg('Masukkan nomor rekening dengan benar.');
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    const paymentMethodLabel =
      channel === 'EWALLET'
        ? `QRIS E-Wallet (a.n. ${cleanSender})`
        : `QRIS Debit (Rek: ${cleanAccNum} • a.n. ${cleanSender})`;

    try {
      const res = await fetch('/api/payment/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...checkoutData,
          paymentMethod: paymentMethodLabel,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Pembayaran gagal diproses.');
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
        <div className="flex items-start justify-between border-b border-slate-100 pb-3.5">
          <div>
            <span className="text-[11px] font-bold tracking-wider text-sky-600 uppercase">
              Pembayaran Resmi FTI LEGACY
            </span>
            <h3 className="mt-0.5 text-lg font-extrabold text-[#071E3D]">
              Selesaikan Pembayaran
            </h3>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-xs font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        {/* Ringkasan Tagihan */}
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-sky-100 bg-[#F3F9FD] p-3.5">
          <div>
            <p className="text-[11px] text-slate-500">Pemesan • Region</p>
            <p className="text-xs font-extrabold text-[#071E3D]">
              {checkoutData.customerName} ({checkoutData.region})
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-500">Total Tagihan</p>
            <p className="text-lg font-extrabold text-emerald-600">
              {formatRupiah(totalAmount)}
            </p>
          </div>
        </div>

        {/* Pilihan Metode: Hanya E-Wallet & Debit */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setChannel('EWALLET');
              setErrorMsg('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              channel === 'EWALLET'
                ? 'bg-[#0B2D52] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            E-Wallet
          </button>
          <button
            type="button"
            onClick={() => {
              setChannel('DEBIT');
              setErrorMsg('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              channel === 'DEBIT'
                ? 'bg-[#0B2D52] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Debit
          </button>
        </div>

        <form onSubmit={handlePay} className="mt-4 space-y-3.5">
          {/* Input Nomor Rekening Khusus Tab Debit */}
          {channel === 'DEBIT' && (
            <div>
              <label className="mb-1 block text-xs font-bold text-[#071E3D]">
                Nomor Rekening *
              </label>
              <input
                type="text"
                inputMode="numeric"
                required
                value={accountNumber}
                onChange={(e) =>
                  setAccountNumber(e.target.value.replace(/\D/g, ''))
                }
                placeholder="Masukkan nomor rekening kamu"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          {/* QRIS Code */}
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-3.5 text-center">
            <div className="w-52 overflow-hidden rounded-xl border border-slate-100">
              <img
                src="/images/qris-fti-legacy.jpeg"
                alt="QRIS Resmi FTI LEGACY"
                className="h-auto w-full object-contain"
              />
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
              {channel === 'DEBIT' ? (
                <>
                  Scan kode QRIS di atas melalui menu QRIS aplikasi{' '}
                  <strong>Debit / M-Banking</strong> sebesar{' '}
                  <strong className="text-[#071E3D]">
                    {formatRupiah(totalAmount)}
                  </strong>
                  .
                </>
              ) : (
                <>
                  Scan kode QRIS di atas melalui aplikasi{' '}
                  <strong>E-Wallet</strong> sebesar{' '}
                  <strong className="text-[#071E3D]">
                    {formatRupiah(totalAmount)}
                  </strong>
                  .
                </>
              )}
            </p>

            <a
              href="/images/qris-fti-legacy.jpeg"
              download="QRIS-FTI-LEGACY.jpeg"
              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-bold text-[#0F4C81] hover:bg-sky-100"
            >
              ⬇ Simpan Gambar QRIS
            </a>
          </div>

          {/* Nama Pengirim */}
          <div>
            <label className="mb-1 block text-xs font-bold text-[#071E3D]">
              {channel === 'DEBIT'
                ? 'Nama Pemilik Rekening *'
                : 'Nama Akun E-Wallet *'}
            </label>
            <input
              type="text"
              required
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Masukkan nama sesuai akun"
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
            {isSubmitting ? 'Memproses Pembayaran...' : 'Bayar'}
          </button>
        </form>
      </div>
    </div>
  );
}