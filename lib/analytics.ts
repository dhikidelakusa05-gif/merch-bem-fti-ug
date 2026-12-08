'use server';

import { revalidatePath } from 'next/cache';
import { db } from '../prisma/db';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const NAMA_BULAN_SINGKAT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

// Ubah baris 16 & 22 menjadi fungsi internal (tanpa export):
function getNowWIB() {
  const now = new Date();
  const wibString = now.toLocaleString('en-US', { timeZone: 'Asia/Jakarta' });
  return new Date(wibString);
}

function getMonthRangeWIB(year: number, monthIndex: number) {
  const monthStr = String(monthIndex + 1).padStart(2, '0');
  const start = new Date(`${year}-${monthStr}-01T00:00:00.000+07:00`);

  const nextYear = monthIndex === 11 ? year + 1 : year;
  const nextMonthStr = String(monthIndex === 11 ? 1 : monthIndex + 2).padStart(2, '0');
  const end = new Date(`${nextYear}-${nextMonthStr}-01T00:00:00.000+07:00`);

  return { start, end };
}

export async function getDashboardAnalytics() {
  const nowWIB = getNowWIB();
  const currentYear = nowWIB.getFullYear();
  const currentMonth = nowWIB.getMonth();
  const { start: monthStart, end: monthEnd } = getMonthRangeWIB(currentYear, currentMonth);

  const [allOrders, allOrderItems, allProducts] = await Promise.all([
    db.orm.public.Order.all(),
    db.orm.public.OrderItem.all(),
    db.orm.public.Product.all(),
  ]);

  const productMap = new Map(allProducts.map((p) => [p.id, p]));

  // 1. Filter pesanan LUNAS & RETUR
  const paidOrders = allOrders.filter((o) => o.status === 'LUNAS');
  const returOrders = allOrders.filter((o) => o.status === 'RETUR');

  // 2. Total Pendapatan Keseluruhan vs Total Pendapatan Bulanan
  const overallRevenue = paidOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const overallPaidCount = paidOrders.length;

  const monthlyPaidOrders = paidOrders.filter(
    (o) => o.createdAt >= monthStart && o.createdAt < monthEnd
  );
  const monthlyRevenue = monthlyPaidOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const monthlyPaidCount = monthlyPaidOrders.length;

  const overallReturCount = returOrders.length;
  const monthlyReturCount = returOrders.filter(
    (o) => o.createdAt >= monthStart && o.createdAt < monthEnd
  ).length;

  // 3. Status Produk: Ready Stock, Stok Habis (0), dan Stok Menipis (1-10)
  const activeProducts = allProducts.filter((p) => p.isActive);
  const totalProducts = activeProducts.length;
  const outOfStockProducts = activeProducts.filter((p) => !p.isPreOrder && p.stock === 0);
  const lowStockProducts = activeProducts.filter(
    (p) => !p.isPreOrder && p.stock > 0 && p.stock <= 10
  );
  const readyStockCount = activeProducts.filter((p) => !p.isPreOrder && p.stock > 0).length;

  // 4. Grafik Penjualan Bulanan (6 bulan terakhir)
  const monthlyChart = Array.from({ length: 6 }, (_, idx) => {
    const d = new Date(currentYear, currentMonth - (5 - idx), 1);
    const y = d.getFullYear();
    const m = d.getMonth();

    const matched = paidOrders.filter((order) => {
      const orderWIB = new Date(
        order.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Jakarta' })
      );
      return orderWIB.getFullYear() === y && orderWIB.getMonth() === m;
    });

    const revenue = matched.reduce((acc, item) => acc + item.totalAmount, 0);

    return {
      key: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: `${NAMA_BULAN_SINGKAT[m]} ${String(y).slice(-2)}`,
      fullLabel: `${NAMA_BULAN[m]} ${y}`,
      revenue,
      orderCount: matched.length,
    };
  });

  // 5. Produk Terlaris (Dari pesanan LUNAS)
  const paidOrderIdSet = new Set(paidOrders.map((o) => o.id));
  const salesByProduct = new Map<
    number,
    { productId: number; name: string; soldCount: number; totalRevenue: number }
  >();

  for (const item of allOrderItems) {
    if (!paidOrderIdSet.has(item.orderId)) continue;
    const prod = productMap.get(item.productId);
    const existing = salesByProduct.get(item.productId) ?? {
      productId: item.productId,
      name: prod?.name ?? 'Produk FTI',
      soldCount: 0,
      totalRevenue: 0,
    };
    existing.soldCount += item.quantity;
    existing.totalRevenue += item.price * item.quantity;
    salesByProduct.set(item.productId, existing);
  }

  const bestSellers = Array.from(salesByProduct.values())
    .sort((a, b) => b.soldCount - a.soldCount)
    .slice(0, 4);

  // 6. Pesanan Terbaru (LUNAS & RETUR)
  const itemsByOrderId = new Map<
    number,
    { id: number; productName: string; size: string | null; quantity: number; price: number }[]
  >();

  for (const item of allOrderItems) {
    const list = itemsByOrderId.get(item.orderId) ?? [];
    list.push({
      id: item.id,
      productName: productMap.get(item.productId)?.name ?? 'Merchandise FTI',
      size: item.size,
      quantity: item.quantity,
      price: item.price,
    });
    itemsByOrderId.set(item.orderId, list);
  }

  const latestOrders = allOrders
    .filter((o) => o.status === 'LUNAS' || o.status === 'RETUR')
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 5)
    .map((order) => ({
      id: order.id,
      orderCode: order.orderCode,
      customerName: order.customerName,
      npm: order.npm ?? '-',
      deliveryMethod: order.deliveryMethod,
      status: order.status,
      totalAmount: order.totalAmount,
      createdAt: order.createdAt,
      items: itemsByOrderId.get(order.id) ?? [],
    }));

  return {
    currentMonthLabel: `${NAMA_BULAN[currentMonth]} ${currentYear}`,
    overallRevenue,
    overallPaidCount,
    monthlyRevenue,
    monthlyPaidCount,
    overallReturCount,
    monthlyReturCount,
    averageOrderValue: overallPaidCount > 0 ? Math.round(overallRevenue / overallPaidCount) : 0,
    totalProducts,
    readyStockCount,
    outOfStockCount: outOfStockProducts.length,
    lowStockCount: lowStockProducts.length,
    monthlyChart,
    bestSellers,
    latestOrders,
  };
}

// Server Action: Tandai pesanan sebagai RETUR & kembalikan stok produk otomatis
export async function markOrderAsRetur(orderId: number) {
  const order = await db.orm.public.Order.where({ id: orderId }).first();
  if (!order || order.status === 'RETUR') return;

  const orderItems = await db.orm.public.OrderItem.where({ orderId }).all();

  await db.orm.public.Order.where({ id: orderId }).update({
    status: 'RETUR',
  });

  for (const item of orderItems) {
    const prod = await db.orm.public.Product.where({ id: item.productId }).first();
    if (prod) {
      await db.orm.public.Product.where({ id: prod.id }).update({
        stock: prod.stock + item.quantity,
      });
    }
  }

  revalidatePath('/admin');
  revalidatePath('/admin/laporan');
  revalidatePath('/');
}