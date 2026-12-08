'use client';

import Link from 'next/link';

export type CatalogProduct = {
  id: number;
  name: string;
  slug: string;
  price: number;
  stock: number;
  isPreOrder: boolean;
  category: string;
  imageUrl: string | null;
  description?: string | null;
};

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

export default function ProductGridWithCheckout({
  products,
}: {
  products: CatalogProduct[];
  isLoggedIn?: boolean;
}) {
  if (!products || products.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-sky-200 bg-white p-12 text-center">
        <p className="text-sm font-bold text-[#071E3D]">
          Belum ada produk aktif di katalog
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {products.map((product) => {
        const hasImage =
          Boolean(product.imageUrl) &&
          product.imageUrl !== '/images/placeholder.jpg';
        const isOutOfStock = !product.isPreOrder && product.stock <= 0;

        return (
          <div
            key={product.id}
            className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-sky-100 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md"
          >
            <div>
              {/* Foto Produk */}
              <Link
                href={`/produk/${product.slug}`}
                className="relative block aspect-square w-full overflow-hidden bg-slate-100"
              >
                {hasImage ? (
                  <img
                    src={product.imageUrl!}
                    alt={product.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-linear-to-tr from-sky-50 to-cyan-100/70 p-4 text-center text-xs font-extrabold tracking-wider text-[#0F4C81] uppercase">
                    {product.category}
                  </div>
                )}

                <span
                  className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-xs ${
                    product.isPreOrder
                      ? 'bg-sky-100 text-[#0B2D52]'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {product.isPreOrder ? 'Pre-Order' : 'Ready Stock'}
                </span>
              </Link>

              {/* Nama & Deskripsi Singkat */}
              <div className="p-4 pb-2">
                <Link href={`/produk/${product.slug}`}>
                  <h3 className="line-clamp-1 text-sm font-extrabold text-[#071E3D] transition group-hover:text-[#0F4C81]">
                    {product.name}
                  </h3>
                </Link>
                <p className="mt-1 line-clamp-1 text-xs text-slate-500">
                  {product.description ||
                    'Merchandise resmi BEM FTI Universitas Gunadarma'}
                </p>
              </div>
            </div>

            {/* Harga, Stok & Tombol Pilih */}
            <div className="p-4 pt-2">
              <div className="mb-3 flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-medium text-slate-400">
                    Harga
                  </p>
                  <p className="text-sm font-extrabold text-[#071E3D]">
                    {formatRupiah(product.price)}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-slate-400">
                  {isOutOfStock
                    ? 'Stok Habis'
                    : product.isPreOrder
                    ? 'PO Dibuka'
                    : `Stok: ${product.stock}`}
                </span>
              </div>

              <Link
                href={`/produk/${product.slug}`}
                className="block w-full rounded-xl bg-linear-to-r from-[#0B2D52] via-[#0F4C81] to-sky-600 py-2.5 text-center text-xs font-extrabold text-white shadow-xs transition hover:from-sky-500 hover:to-cyan-500 hover:text-slate-950"
              >
                Pilih
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}