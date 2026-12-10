import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { expireStalePendingOrders } from '../../../../lib/expirePendingOrders';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';

export async function GET(req: NextRequest) {
  await expireStalePendingOrders();

  const orderCode = String(
    req.nextUrl.searchParams.get('orderCode') || ''
  ).trim();
  if (!orderCode) {
    return NextResponse.json({ error: 'orderCode required' }, { status: 400 });
  }

  const order = await db.orm.public.Order.where({ orderCode }).first();
  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  if (order.status === 'LUNAS' || order.status === 'BATAL') {
    return NextResponse.json({
      orderCode: order.orderCode,
      status: order.status,
      totalAmount: order.totalAmount,
    });
  }

  // Fallback langsung tanya ke server Midtrans jika webhook terlambat masuk
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (serverKey) {
    try {
      const isProduction = process.env.MIDTRANS_IS_PRODUCTION === 'true';
      const baseUrl = isProduction
        ? 'https://api.midtrans.com'
        : 'https://api.sandbox.midtrans.com';
      const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;

      const statusRes = await fetch(
        `${baseUrl}/v2/${encodeURIComponent(orderCode)}/status`,
        {
          headers: {
            Accept: 'application/json',
            Authorization: authHeader,
          },
          cache: 'no-store',
        }
      );

      if (statusRes.ok) {
        const data = await statusRes.json();
        const txStatus = String(data?.transaction_status || '');

        if (txStatus === 'settlement' || txStatus === 'capture') {
          await db.orm.public.Order.where({ id: order.id }).update({
            status: 'LUNAS',
            paymentProof: 'QRIS Midtrans (Auto-Verified)',
          });
          await notifyAdminOrderPaid(order.id);
          revalidatePath('/');
          revalidatePath('/admin');
          revalidatePath('/pesanan');

          return NextResponse.json({
            orderCode: order.orderCode,
            status: 'LUNAS',
            totalAmount: order.totalAmount,
          });
        }
      }
    } catch {
      // Abaikan jika Midtrans sedang tidak merespons
    }
  }

  return NextResponse.json({
    orderCode: order.orderCode,
    status: order.status,
    totalAmount: order.totalAmount,
  });
}