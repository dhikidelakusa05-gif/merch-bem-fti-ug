import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import {
  expireStalePendingOrders,
  PAYMENT_TIMEOUT_MS,
} from '../../../../lib/expirePendingOrders';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const orderCode = req.nextUrl.searchParams.get('orderCode')?.trim();

  if (!orderCode) {
    return NextResponse.json(
      { error: 'Kode pesanan wajib disertakan.' },
      { status: 400 }
    );
  }

  await expireStalePendingOrders();

  const order = await db.orm.public.Order.where({ orderCode }).first();

  if (!order) {
    return NextResponse.json(
      { error: 'Pesanan tidak ditemukan.' },
      { status: 404 }
    );
  }

  let currentStatus = order.status;

  // Cek langsung ke Midtrans jika status lokal masih PENDING
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (currentStatus === 'PENDING' && serverKey) {
    try {
      const isProduction = process.env.MIDTRANS_IS_PRODUCTION === 'true';
      const midtransBaseUrl = isProduction
        ? 'https://api.midtrans.com'
        : 'https://api.sandbox.midtrans.com';
      const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;

      const statusRes = await fetch(
        `${midtransBaseUrl}/v2/${encodeURIComponent(orderCode)}/status`,
        {
          headers: {
            Accept: 'application/json',
            Authorization: authHeader,
          },
          cache: 'no-store',
        }
      );

      if (statusRes.ok) {
        const statusData = await statusRes.json();
        const txStatus = String(statusData.transaction_status ?? '');
        const fraudStatus = String(statusData.fraud_status ?? '');

        if (
          txStatus === 'settlement' ||
          (txStatus === 'capture' && fraudStatus !== 'challenge')
        ) {
          await db.orm.public.Order.where({ id: order.id }).update({
            status: 'LUNAS',
          });
          currentStatus = 'LUNAS';
          await notifyAdminOrderPaid(order.id);
          revalidatePath('/admin');
          revalidatePath('/pesanan');
        }
      }
    } catch {
      // Abaikan gangguan sementara, lanjut pada polling berikutnya
    }
  }

  const expiresAt = new Date(
    order.createdAt.getTime() + PAYMENT_TIMEOUT_MS
  ).toISOString();

  return NextResponse.json({
    orderCode: order.orderCode,
    status: currentStatus,
    expiresAt,
  });
}