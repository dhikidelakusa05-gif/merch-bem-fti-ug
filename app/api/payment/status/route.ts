import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../prisma/db';
import { expireStalePendingOrders } from '../../../../lib/expirePendingOrders';

export async function GET(req: NextRequest) {
  await expireStalePendingOrders();

  const orderCode = String(req.nextUrl.searchParams.get('orderCode') || '').trim();
  if (!orderCode) {
    return NextResponse.json({ error: 'orderCode required' }, { status: 400 });
  }

  const order = await db.orm.public.Order.where({ orderCode }).first();
  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  return NextResponse.json({
    orderCode: order.orderCode,
    status: order.status,
    totalAmount: order.totalAmount,
  });
}