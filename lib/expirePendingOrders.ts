import { revalidatePath } from 'next/cache';
import { db } from '../prisma/db';

export const PAYMENT_TIMEOUT_MS = 10 * 60 * 1000; // 10 menit

export async function expireStalePendingOrders(): Promise<number> {
  const now = Date.now();
  const allOrders = await db.orm.public.Order.all();

  const expiredOrders = allOrders.filter(
    (o) =>
      o.status === 'PENDING' &&
      now - o.createdAt.getTime() >= PAYMENT_TIMEOUT_MS
  );

  if (expiredOrders.length === 0) {
    return 0;
  }

  for (const order of expiredOrders) {
    const orderItems = await db.orm.public.OrderItem.where({
      orderId: order.id,
    }).all();

    for (const item of orderItems) {
      const prod = await db.orm.public.Product.where({
        id: item.productId,
      }).first();

      if (prod) {
        await db.orm.public.Product.where({ id: prod.id }).update({
          stock: prod.stock + item.quantity,
        });
      }
    }

    await db.orm.public.Order.where({ id: order.id }).update({
      status: 'BATAL',
    });
  }

  try {
    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath('/pesanan');
  } catch {
    // Abaikan jika dipanggil di luar konteks render
  }

  return expiredOrders.length;
}