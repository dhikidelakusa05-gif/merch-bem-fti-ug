import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../prisma/db';
import {
  expireStalePendingOrders,
  PAYMENT_TIMEOUT_MS,
} from '../../../../lib/expirePendingOrders';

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

  const expiresAt = new Date(
    order.createdAt.getTime() + PAYMENT_TIMEOUT_MS
  ).toISOString();

  return NextResponse.json({
    orderCode: order.orderCode,
    status: order.status,
    expiresAt,
  });
}