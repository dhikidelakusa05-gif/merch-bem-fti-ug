'use client';

import { useState, useActionState } from 'react';
import Link from 'next/link';
import { resetPassword } from '../authActions';

export default function ForgotPasswordPage() {
  const [state, formAction, isPending] = useActionState(resetPassword, null);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Panel Kiri */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-linear-to-br from-[#061A35] via-[#0F4C81] to-[#1D79AC] p-12 text-white lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-20 h-80 w-80 rounded-full bg-cyan-300/25 blur-3xl"
        />

        <Link href="/" className="relative flex items-center gap-3">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full bg-[#061A35] shadow-sm ring-2 ring-cyan-300/45">
            <img
              src="/logo-bem-fti.jpg"
              alt="Logo BEM FTI UG"
              className="h-full w-full object-cover"
            />
          </div>
          <span className="text-lg font-extrabold tracking-tight">
            FTI LEGACY
          </span>
        </Link>

        <div className="relative max-w-md space-y-6">
          <blockquote className="text-3xl leading-snug font-bold tracking-tight">
            “Belanja atribut resmi FTI lebih mudah, pembayaran aman, pengambilan
            praktis di 4 region kampus.”
          </blockquote>

          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-cyan-300/20 text-xs font-bold text-cyan-200 ring-1 ring-cyan-300/40">
              BEM
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                Kabinet Nalasakti Abadi
              </p>
              <p className="text-xs text-sky-200">
                BEM FTI Universitas Gunadarma
              </p>
            </div>
          </div>
        </div>

        <div className="relative flex items-center gap-6 text-xs text-sky-200">
          <span>✓ Verifikasi NPM, Email &amp; WA</span>
          <span>✓ Enkripsi Password</span>
          <span>✓ Aman &amp; Cepat</span>
        </div>
      </div>

      {/* Panel Kanan */}
      <div className="flex flex-col justify-between bg-white p-6 sm:p-12">
        <div className="flex items-center justify-between text-xs font-medium text-slate-600">
          <Link href="/login" className="hover:text-[#0F4C81]">
            ← Kembali ke Login
          </Link>
          <Link href="/" className="hover:text-[#0F4C81]">
            Beranda
          </Link>
        </div>

        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#071E3D]">
            Atur Ulang Password
          </h1>
          <p className="mt-1.5 text-xs text-slate-500">
            Masukkan <strong>NPM</strong>, <strong>Email</strong>, dan{' '}
            <strong>Nomor WhatsApp</strong> yang digunakan saat pendaftaran.
          </p>

          {state?.error && (
            <div className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
              {state.error}
            </div>
          )}

          <form action={formAction} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                NPM Terdaftar *
              </label>
              <input
                type="text"
                name="npm"
                inputMode="numeric"
                required
                placeholder="Masukkan angka NPM (contoh: 50425xxx)"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Email Terdaftar *
              </label>
              <input
                type="email"
                name="email"
                required
                placeholder="Email yang digunakan saat daftar"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nomor WhatsApp Terdaftar *
              </label>
              <input
                type="tel"
                name="whatsapp"
                inputMode="tel"
                required
                placeholder="Contoh: 0812xxxxxxxx"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Password Baru *
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  name="newPassword"
                  minLength={6}
                  required
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 pr-16 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-slate-400 hover:text-sky-700"
                >
                  {showNewPassword ? 'Tutup' : 'Lihat'}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Konfirmasi Password Baru *
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  minLength={6}
                  required
                  placeholder="Ulangi password baru"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 pr-16 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-medium text-slate-400 hover:text-sky-700"
                >
                  {showConfirmPassword ? 'Tutup' : 'Lihat'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="w-full rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-3 text-sm font-bold text-white shadow-sm transition hover:from-[#071E3D] hover:to-sky-500 disabled:opacity-50"
            >
              {isPending ? 'Menyimpan Password...' : 'Simpan Password Baru'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500">
            Ingat password Anda?{' '}
            <Link
              href="/login"
              className="font-bold text-[#0F4C81] hover:text-sky-600"
            >
              Masuk sekarang
            </Link>
          </p>
        </div>

        <div className="flex flex-col items-center gap-1 text-center text-[11px] text-slate-400">
          <span>
            Kabinet Nalasakti Abadi — BEM FTI Universitas Gunadarma
          </span>
        </div>
      </div>
    </div>
  );
}