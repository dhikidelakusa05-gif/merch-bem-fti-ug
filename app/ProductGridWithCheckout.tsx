'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from './context/CartContext';

export type CatalogProduct = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  stock: number;
  category: string;
  imageUrl: string | null;
  isPreOrder: boolean;
};

const APPAREL_SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'] as const;

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

export default function ProductGridWithCheckout({
  products,
  isLoggedIn,
}: {
  products: CatalogProduct[];
  isLoggedIn: boolean;
}) {
  const router = useRouter();
  const { addToCart } = useCart();
  const [loggedIn, setLoggedIn] = useState(isLoggedIn);
  const [selectedSizes, setSelectedSizes] = useState<Record<number, string>>({});
  const [toastProduct, setToastProduct] = useState<string | null>(null);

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

  if (products.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-sky-200 bg-white p-12 text-center">
        <p className="text-sm font-medium text-slate-600">
          Belum ada produk merchandise yang ditampilkan.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Admin BEM FTI UG dapat menambahkan produk melalui Portal Admin.
        </p>
      </div>
    );
  }

  const handleAdd = (product: CatalogProduct) => {
    if (!loggedIn) {
      router.push('/login?reason=cart');
      return;
    }

    const isApparel = product.category.toLowerCase().includes('apparel');
    const size = selectedSizes[product.id] || (isApparel ? 'L' : 'Standar');

    addToCart({
      productId: product.id,
      name: product.name,
      price: product.price,
      size,
      quantity: 1,
      stock: product.stock,
      isPreOrder: product.isPreOrder,
      category: product.category,
      imageUrl: product.imageUrl,
    });

    setToastProduct(`${product.name} (${size})`);
    setTimeout(() => setToastProduct(null), 3500);
  };

  return (
    <>
      {toastProduct && loggedIn && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-2xl border border-sky-700/50 bg-[#061A35] px-4 py-3 text-xs text-white shadow-xl">
          <span>
            ✓ <strong>{toastProduct}</strong> masuk keranjang
          </span>
          <Link
            href="/keranjang"
            className="rounded-lg bg-linear-to-r from-cyan-300 to-sky-400 px-3 py-1.5 font-extrabold text-slate-950 hover:from-cyan-200 hover:to-sky-300"
          >
            Lihat Keranjang →
          </Link>
        </div>
      )}

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => {
          const isOutOfStock = !product.isPreOrder && product.stock <= 0;
          const isApparel = product.category.toLowerCase().includes('apparel');
          const activeSize = selectedSizes[product.id] || 'L';
          const hasImage =
            Boolean(product.imageUrl) &&
            product.imageUrl !== '/images/placeholder.jpg';
          const detailHref = `/produk/${product.slug}`;

          return (
            <div
              key={product.id}
              className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-sm transition hover:-translate-y-1 hover:border-sky-300 hover:shadow-md hover:shadow-sky-900/5"
            >
              <div>
                <Link
                  href={detailHref}
                  className="relative flex h-48 items-center justify-center overflow-hidden bg-linear-to-tr from-sky-50 via-cyan-50/70 to-blue-100/70"
                >
                  {hasImage ? (
                    <img
                      src={product.imageUrl!}
                      alt={product.name}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <span className="rounded-2xl bg-white/95 px-4 py-2 text-xs font-bold tracking-wider text-[#0F4C81] uppercase shadow-sm">
                      {product.category}
                    </span>
                  )}

                  <span
                    className={`absolute top-3 right-3 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-xs ${
                      product.isPreOrder
                        ? 'bg-sky-100 text-[#0B2D52]'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {product.isPreOrder ? 'Pre-Order' : 'Ready Stock'}
                  </span>
                </Link>

                <div className="p-5">
                  <Link href={detailHref}>
                    <h3 className="line-clamp-2 text-base font-bold text-[#071E3D] transition group-hover:text-sky-600">
                      {product.name}
                    </h3>
                  </Link>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500">
                    {product.description}
                  </p>

                  {isApparel && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {APPAREL_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() =>
                            setSelectedSizes((prev) => ({
                              ...prev,
                              [product.id]: sz,
                            }))
                          }
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                            activeSize === sz
                              ? 'bg-[#0B2D52] text-white'
                              : 'bg-sky-50 text-slate-600 hover:bg-sky-100'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-sky-50 px-5 py-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-400">Harga</p>
                    <p className="text-base font-extrabold text-[#071E3D]">
                      {formatRupiah(product.price)}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-500">
                    {product.isPreOrder ? 'PO Dibuka' : `Stok: ${product.stock}`}
                  </span>
                </div>

                {!loggedIn && !isOutOfStock ? (
                  <Link
                    href="/login?reason=cart"
                    className="mt-4 block w-full rounded-xl border border-sky-200 bg-sky-50 py-2.5 text-center text-xs font-bold text-[#0B2D52] transition hover:bg-sky-100"
                  >
                    Masuk untuk Memesan
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={isOutOfStock}
                    onClick={() => handleAdd(product)}
                    className="mt-4 w-full rounded-xl bg-linear-to-r from-[#0B2D52] to-[#0F4C81] py-2.5 text-xs font-bold text-white transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:text-white"
                  >
                    {isOutOfStock ? 'Stok Habis' : '+ Tambah ke Keranjang'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}