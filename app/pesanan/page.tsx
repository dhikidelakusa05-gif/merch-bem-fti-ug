import { Suspense } from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { verifySession } from '../../lib/session';
import { expireStalePendingOrders } from '../../lib/expirePendingOrders';
import { db } from '../../prisma/db';
import Navbar from '../components/Navbar';
import { SessionUser } from '../components/NavbarClient';

export const dynamic = 'force-dynamic';

function formatRupiah(angka: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

async function PesananContent() {
  const cookieStore = await cookies();
  const raw = cookieStore.get('user_session')?.value;
  const user = verifySession<SessionUser>(raw);

  if (!user) {
    redirect('/login?reason=pesanan');
  }

  // Lepas stok otomatis jika ada transaksi QRIS yang melewati batas 10 menit
  await expireStalePendingOrders();

  const rawOrders = await db.orm.public.Order.where({ npm: user.npm }).all();

  // Hanya tampilkan pesanan yang sudah dibayar (LUNAS)
  const orders = rawOrders
    .filter((o) => o.status === 'LUNAS')
    .sort((a, b) => b.id - a.id);

  const allProducts = await db.orm.public.Product.all();
  const productMap = new Map(allProducts.map((p) => [p.id, p.name]));

  const enrichedOrders = await Promise.all(
    orders.map(async (order) => {
      const items = await db.orm.public.OrderItem.where({
        orderId: order.id,
      }).all();
      return {
        ...order,
        items: items.map((item) => ({
          ...item,
          productName:
            productMap.get(item.productId) || `Produk #${item.productId}`,
        })),
      };
    })
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <Link
            href="/#katalog"
            className="text-xs font-medium text-slate-500 hover:text-[#0F4C81]"
          >
            ← Kembali ke Katalog
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#071E3D] sm:text-3xl">
            Pesanan Saya
          </h1>
        </div>
      </div>

      {enrichedOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sky-200 bg-white p-14 text-center">
          <p className="text-base font-bold text-[#071E3D]">
            Belum ada pesanan tercatat
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Pesanan yang sudah dibayar akan otomatis muncul di sini dengan
            status LUNAS.
          </p>
          <Link
            href="/#katalog"
            className="mt-5 inline-block rounded-xl bg-linear-to-r from-[#0B2D52] to-sky-600 px-6 py-2.5 text-xs font-bold text-white hover:from-[#071E3D] hover:to-sky-500"
          >
            Belanja Sekarang
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {enrichedOrders.map((order) => {
            const regionLabel = order.deliveryMethod.startsWith('Region ')
              ? order.deliveryMethod
              : `Region ${order.deliveryMethod}`;

            return (
              <div
                key={order.id}
                className="rounded-2xl border border-sky-100 bg-white p-5 shadow-xs sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-[#071E3D]">
                      #{order.orderCode}
                    </span>
                    <span className="rounded-lg bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-[#0F4C81]">
                      {regionLabel}
                    </span>
                  </div>

                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-extrabold text-emerald-800">
                    LUNAS
                  </span>
                </div>

                {order.items.length > 0 && (
                  <div className="mt-4 space-y-1.5 border-y border-sky-50 py-3 text-xs text-slate-600">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between"
                      >
                        <span>
                          {item.productName} ({item.size}) × {item.quantity}
                        </span>
                        <span className="font-bold text-[#071E3D]">
                          {formatRupiah(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Pemesan: {order.customerName} ({order.npm})
                  </p>
                  <p className="text-sm font-extrabold text-[#071E3D]">
                    Total: {formatRupiah(order.totalAmount)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default function PesananPage() {
  return (
    <div className="min-h-screen bg-[#F3F9FD] text-slate-900">
      <Suspense fallback={<div className="h-16 bg-[#061A35]" />}>
        <Navbar />
      </Suspense>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Memuat riwayat pesanan...
          </div>
        }
      >
        <PesananContent />
      </Suspense>
    </div>
  );
}