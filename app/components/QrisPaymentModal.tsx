'use client';

import React, { useState } from 'react';

interface QrisPaymentModalProps {
  orderCode: string;
  totalAmount: number;
  customerName: string;
  onSuccess: () => void;
}

const BANK_OPTIONS = [
  { id: 'BRI', label: 'Bank BRI', appName: 'BRImo', placeholder: 'Masukkan nomor rekening BRI kamu' },
  { id: 'Mandiri', label: 'Bank Mandiri', appName: "Livin' by Mandiri", placeholder: 'Masukkan nomor rekening Mandiri kamu' },
  { id: 'BCA', label: 'Bank BCA', appName: 'BCA mobile / myBCA', placeholder: 'Masukkan nomor rekening BCA kamu' },
  { id: 'BNI', label: 'Bank BNI', appName: 'BNI Mobile / wondr', placeholder: 'Masukkan nomor rekening BNI kamu' },
  { id: 'Bank Lainnya', label: 'Bank / ATM Lainnya', appName: 'M-Banking bank kamu', placeholder: 'Masukkan nomor rekening kamu' },
] as const;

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
  const [channel, setChannel] = useState<'EWALLET' | 'BANK'>('EWALLET');
  const [selectedBank, setSelectedBank] = useState<string>('BRI');
  const [buyerAccountNumber, setBuyerAccountNumber] = useState<string>('');
  const [senderName, setSenderName] = useState<string>(customerName || '');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const activeBankInfo =
    BANK_OPTIONS.find((b) => b.id === selectedBank) ?? BANK_OPTIONS[0];

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanSender = senderName.trim();
    const cleanAccNum = buyerAccountNumber.replace(/\D/g, '');

    if (!cleanSender) {
      setErrorMsg('Masukkan nama pemilik akun / rekening pengirim terlebih dahulu.');
      return;
    }

    if (channel === 'BANK' && cleanAccNum.length < 6) {
      setErrorMsg(`Masukkan nomor rekening ${selectedBank} kamu dengan benar.`);
      return;
    }

    setErrorMsg('');
    setIsSubmitting(true);

    const paymentMethodLabel =
      channel === 'EWALLET'
        ? `QRIS E-Wallet (a.n. ${cleanSender})`
        : `QRIS ${activeBankInfo.label} (Rek: ${cleanAccNum} • a.n. ${cleanSender})`;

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

        {/* Pilihan Jalur Bayar */}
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
            E-Wallet (GoPay / OVO / DANA)
          </button>
          <button
            type="button"
            onClick={() => {
              setChannel('BANK');
              setErrorMsg('');
            }}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              channel === 'BANK'
                ? 'bg-[#0B2D52] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Debit / M-Banking (BRI, Mandiri, dll)
          </button>
        </div>

        {/* Form & Instruksi Pembayaran */}
        <form onSubmit={handleConfirm} className="mt-4 space-y-3.5">
          {channel === 'BANK' && (
            <div className="space-y-3 rounded-2xl border border-sky-100 bg-sky-50/60 p-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#071E3D]">
                  Pilih Bank Kamu *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {BANK_OPTIONS.map((bank) => (
                    <button
                      key={bank.id}
                      type="button"
                      onClick={() => setSelectedBank(bank.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                        selectedBank === bank.id
                          ? 'bg-[#0B2D52] text-white shadow-2xs'
                          : 'border border-sky-200 bg-white text-slate-700 hover:bg-sky-100'
                      }`}
                    >
                      {bank.id}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#071E3D]">
                  Nomor Rekening {activeBankInfo.label} Kamu *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={buyerAccountNumber}
                  onChange={(e) =>
                    setBuyerAccountNumber(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder={activeBankInfo.placeholder}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* Barcode QRIS Merchant (Tujuan Dana Masuk) */}
          <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white p-3.5 text-center">
            <div className="w-52 overflow-hidden rounded-xl border border-slate-100">
              <img
                src="/images/qris-fti-legacy.jpeg"
                alt="QRIS Resmi FTI LEGACY"
                className="h-auto w-full object-contain"
              />
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
              {channel === 'BANK' ? (
                <>
                  Buka aplikasi <strong>{activeBankInfo.appName}</strong>, pilih
                  menu <strong>QRIS</strong>, lalu scan kode di atas sebesar{' '}
                  <strong className="text-[#071E3D]">
                    {formatRupiah(totalAmount)}
                  </strong>
                  .
                </>
              ) : (
                <>
                  Scan menggunakan <strong>GoPay, OVO, DANA, atau ShopeePay</strong>{' '}
                  sebesar{' '}
                  <strong className="text-[#071E3D]">
                    {formatRupiah(totalAmount)}
                  </strong>
                  .
                </>
              )}
            </p>

            <a
              href="/images/qris-fti-legacy.jpeg"
              download={`QRIS-FTI-LEGACY-${orderCode}.jpeg`}
              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-bold text-[#0F4C81] hover:bg-sky-100"
            >
              ⬇ Simpan Gambar QRIS
            </a>
          </div>

          {/* Nama Pengirim */}
          <div>
            <label className="mb-1 block text-xs font-bold text-[#071E3D]">
              {channel === 'BANK'
                ? `Nama Pemilik Rekening ${activeBankInfo.label} *`
                : 'Nama Akun E-Wallet Pengirim *'}
            </label>
            <input
              type="text"
              required
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Masukkan nama sesuai rekening / akun"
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