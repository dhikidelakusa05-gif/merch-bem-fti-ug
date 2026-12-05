'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '../../context/CartContext';
import type { CatalogProduct } from '../../ProductGridWithCheckout';

const APPAREL_SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'] as const;

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

export default function ProductDetailClient({
  product,
  isLoggedIn,
}: {
  product: CatalogProduct;
  isLoggedIn: boolean;
}) {
  const router = useRouter();
  const { addToCart } = useCart();

  const isApparel = product.category.toLowerCase().includes('apparel');
  const isOutOfStock = !product.isPreOrder && product.stock <= 0;
  const maxQty = product.isPreOrder ? 50 : Math.max(1, product.stock);
  const hasImage =
    Boolean(product.imageUrl) && product.imageUrl !== '/images/placeholder.jpg';

  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
  const [selectedSize, setSelectedSize] = useState<string>(
    isApparel ? 'L' : 'Standar'
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [toastOpen, setToastOpen] = useState<boolean>(false);

  useEffect(() => {
    setLoggedIn(isLoggedIn);
  }, [isLoggedIn]);

  useEffect(() => {
    const syncAuth = () => {
      const win = window as Window & { __BEM_USER_LOGGED_IN__?: boolean };
      if (typeof win.__BEM_USER_LOGGED_IN__ === 'boolean') {
        setLoggedIn(win.__BEM_USER_LOGGED_IN__);
      }
    };

    syncAuth();
    window.addEventListener('bem-auth-change', syncAuth);
    return () => window.removeEventListener('bem-auth-change', syncAuth);
  }, []);

  const pushProductToCart = () => {
    addToCart({
      productId: product.id,
      name: product.name,
      price: product.price,
      size: selectedSize,
      quantity,
      stock: product.stock,
      isPreOrder: product.isPreOrder,
      category: product.category,
      imageUrl: product.imageUrl,
    });
  };

  const handleAddToCart = () => {
    if (!loggedIn) {
      router.push('/login?reason=cart');
      return;
    }

    pushProductToCart();
    setToastOpen(true);
    setTimeout(() => setToastOpen(false), 3500);
  };

  const handleBuyNow = () => {
    if (!loggedIn) {
      router.push('/login?reason=cart');
      return;
    }

    pushProductToCart();
    router.push('/keranjang');
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {toastOpen && loggedIn && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-2xl border border-sky-700/50 bg-[#061A35] px-4 py-3 text-xs text-white shadow-xl">
          <span>
            ✓ <strong>{product.name}</strong> ({selectedSize} × {quantity}) masuk
            keranjang
          </span>
          <Link
            href="/keranjang"
            className="rounded-lg bg-linear-to-r from-cyan-300 to-sky-400 px-3 py-1.5 font-extrabold text-slate-950 hover:from-cyan-200 hover:to-sky-300"
          >
            Lihat Keranjang →
          </Link>
        </div>
      )}

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="mb-6 flex flex-wrap items-center gap-2 text-xs text-slate-500"
      >
        <Link href="/" className="transition hover:text-[#0F4C81]">
          Beranda
        </Link>
        <span>/</span>
        <Link href="/#katalog" className="transition hover:text-[#0F4C81]">
          Katalog
        </Link>
        <span>/</span>
        <span className="font-semibold text-[#071E3D]">{product.name}</span>
      </nav>

      {/* Konten Utama 2 Kolom */}
      <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Kiri: Foto Produk Besar */}
        <div className="lg:col-span-6">
          <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-3xl border border-sky-100 bg-white shadow-sm">
            {hasImage ? (
              <img
                src={product.imageUrl!}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-linear-to-tr from-sky-50 via-cyan-50/70 to-blue-100/70 p-8">
                <span className="rounded-2xl bg-white px-6 py-3 text-sm font-extrabold tracking-wider text-[#0F4C81] uppercase shadow-sm">
                  {product.category}
                </span>
              </div>
            )}

            <span
              className={`absolute top-4 right-4 rounded-full px-3 py-1 text-xs font-bold shadow-xs ${
                product.isPreOrder
                  ? 'bg-sky-100 text-[#0B2D52]'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {product.isPreOrder ? 'Pre-Order' : 'Ready Stock'}
            </span>
          </div>
        </div>

        {/* Kanan: Detail, Ukuran S-XXXL, Jumlah & Tombol Beli */}
        <div className="flex flex-col justify-between lg:col-span-6">
          <div>
            <span className="inline-block rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-[#0F4C81]">
              {product.category}
            </span>

            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#071E3D] sm:text-3xl">
              {product.name}
            </h1>

            <p className="mt-3 text-3xl font-extrabold text-[#071E3D]">
              {formatRupiah(product.price)}
            </p>

            <p className="mt-2 text-xs font-semibold text-emerald-700">
              {isOutOfStock ? (
                <span className="text-red-600">✕ Stok sedang habis</span>
              ) : product.isPreOrder ? (
                '✓ Sistem Pre-Order (PO) dibuka'
              ) : (
                `✓ Stok tersedia (${product.stock} item)`
              )}
            </p>

            <hr className="my-5 border-sky-100" />

            {/* Pilihan Ukuran S - XXXL */}
            {isApparel && (
              <div className="mb-5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-bold text-[#071E3D]">
                    Pilih Ukuran:
                  </span>
                  <span className="text-xs font-semibold text-[#0F4C81]">
                    Ukuran {selectedSize}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {APPAREL_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSelectedSize(sz)}
                      className={`min-w-12 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                        selectedSize === sz
                          ? 'border-[#0B2D52] bg-[#0B2D52] text-white shadow-xs'
                          : 'border-sky-200 bg-white text-slate-700 hover:border-sky-400 hover:bg-sky-50'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Deskripsi Produk */}
            <div>
              <h2 className="text-xs font-bold text-[#071E3D]">
                Deskripsi Produk
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {product.description ||
                  'Atribut dan merchandise resmi BEM FTI Universitas Gunadarma Kabinet Nalasakti Abadi 2026/2027.'}
              </p>
            </div>

            <hr className="my-5 border-sky-100" />

            {/* Pengatur Jumlah */}
            <div className="flex items-center gap-4">
              <span className="text-xs font-bold text-[#071E3D]">Jumlah:</span>
              <div className="flex items-center overflow-hidden rounded-xl border border-sky-200 bg-white">
                <button
                  type="button"
                  disabled={isOutOfStock || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="h-9 w-9 text-sm font-bold text-slate-700 transition hover:bg-sky-50 disabled:opacity-40"
                >
                  −
                </button>
                <span className="w-10 text-center text-xs font-extrabold text-[#071E3D]">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={isOutOfStock || quantity >= maxQty}
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  className="h-9 w-9 text-sm font-bold text-slate-700 transition hover:bg-sky-50 disabled:opacity-40"
                >
                  +
                </button>
              </div>
              <span className="text-xs text-slate-400">
                {product.isPreOrder
                  ? 'Maks. 50 / transaksi'
                  : `Maks. ${product.stock}`}
              </span>
            </div>

            {/* Tombol Tambah ke Keranjang & Beli Sekarang */}
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleAddToCart}
                className="flex items-center justify-center gap-2 rounded-xl border-2 border-[#0B2D52] bg-white py-3 text-xs font-extrabold text-[#0B2D52] transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400"
              >
                <span>🛒</span>
                <span>Tambah ke Keranjang</span>
              </button>

              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleBuyNow}
                className="rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-3 text-xs font-extrabold text-white shadow-sm transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:text-white"
              >
                {isOutOfStock
                  ? 'Stok Habis'
                  : !loggedIn
                  ? 'Masuk untuk Membeli'
                  : 'Beli Sekarang'}
              </button>
            </div>

            {/* 3 Kartu Info */}
            <div className="mt-6 grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-sky-100 bg-white p-3">
                <p className="text-[11px] font-bold text-[#071E3D]">
                  4 Region Kampus
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Depok, KLM, KRC, CGK
                </p>
              </div>
              <div className="rounded-xl border border-sky-100 bg-white p-3">
                <p className="text-[11px] font-bold text-[#071E3D]">
                  Pembayaran Aman
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Via Midtrans Gateway
                </p>
              </div>
              <div className="rounded-xl border border-sky-100 bg-white p-3">
                <p className="text-[11px] font-bold text-[#071E3D]">
                  Official Merch
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  BEM FTI UG 2026/2027
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Kembali ke Katalog */}
      <div className="mt-12 border-t border-sky-100 pt-6">
        <Link
          href="/#katalog"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-[#0F4C81]"
        >
          ← Kembali ke Katalog
        </Link>
      </div>
    </main>
  );
}