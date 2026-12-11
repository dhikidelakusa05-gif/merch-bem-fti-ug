import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';
import { checkRateLimit, getClientIp } from '../../../../lib/security';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const limit = checkRateLimit(`demo-confirm:${ip}`, 10, 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const secretKey = (process.env.DEMO_CONFIRM_KEY || '').trim();
  const incomingKey = String(req.nextUrl.searchParams.get('key') || '').trim();

  if (!secretKey || incomingKey.length !== secretKey.length) {
    return NextResponse.json({ error: 'Not Found' }, { status: 404 });
  }

  const isValid = crypto.timingSafeEqual(
    Buffer.from(secretKey, 'utf8'),
    Buffer.from(incomingKey, 'utf8')
  );
  if (!isValid) {
    return NextResponse.json({ error: 'Not Found' }, { status: 404 });
  }

  const allOrders = await db.orm.public.Order.all();
  const pendingOrders = allOrders
    .filter((o) => o.status === 'PENDING')
    .sort((a, b) => b.id - a.id);

  const targetOrder = pendingOrders[0];
  if (!targetOrder) {
    return NextResponse.json({
      success: false,
      message: 'Tidak ada pesanan PENDING yang menunggu konfirmasi.',
    });
  }

  await db.orm.public.Order.where({ id: targetOrder.id }).update({
    status: 'LUNAS',
    paymentProof: 'QRIS Midtrans (Auto-Verified)',
  });

  await notifyAdminOrderPaid(targetOrder.id);

  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath('/pesanan');

  return NextResponse.json({
    success: true,
    orderCode: targetOrder.orderCode,
    customerName: targetOrder.customerName,
    totalAmount: targetOrder.totalAmount,
    status: 'LUNAS',
  });
}