import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../prisma/db';


function verifyMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string,
  incomingSignature: string
): boolean {
  const payload = `${orderId}${statusCode}${grossAmount}${serverKey}`;
  const expectedSignature = crypto
    .createHash('sha512')
    .update(payload)
    .digest('hex');

  const incomingBuf = Buffer.from(incomingSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');

  if (incomingBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(incomingBuf, expectedBuf);
}

export async function POST(req: NextRequest) {
  try {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      return NextResponse.json({ error: 'Server key missing' }, { status: 500 });
    }

    const body = await req.json();
    const orderId = String(body?.order_id || '');
    const statusCode = String(body?.status_code || '');
    const grossAmount = String(body?.gross_amount || '');
    const signatureKey = String(body?.signature_key || '');
    const transactionStatus = String(body?.transaction_status || '');
    const fraudStatus = String(body?.fraud_status || '');
    const paymentType = String(body?.payment_type || 'Midtrans');

    // 1. Validasi signature SHA-512 dari Midtrans
    const isValidSignature = verifyMidtransSignature(
      orderId,
      statusCode,
      grossAmount,
      serverKey,
      signatureKey
    );

    if (!isValidSignature) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    const order = await db.orm.public.Order.where({ orderCode: orderId }).first();
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    // 2. Cocokkan nominal bayar dengan total di database
    if (Math.round(Number(grossAmount)) !== order.totalAmount) {
      return NextResponse.json({ error: 'Amount mismatch' }, { status: 400 });
    }

    if (order.status === 'LUNAS') {
      return NextResponse.json({ received: true, status: 'ALREADY_PAID' });
    }

    const isPaid =
      transactionStatus === 'settlement' ||
      (transactionStatus === 'capture' && fraudStatus === 'accept');

    const isCancelledOrExpired =
      transactionStatus === 'cancel' ||
      transactionStatus === 'deny' ||
      transactionStatus === 'expire';

    if (isPaid) {
      await db.orm.public.Order.where({ id: order.id }).update({
        status: 'LUNAS',
        paymentProof: `Midtrans (${paymentType.toUpperCase()})`,
      });
    } else if (isCancelledOrExpired && order.status === 'PENDING') {
      const items = await db.orm.public.OrderItem.where({
        orderId: order.id,
      }).all();

      await db.orm.public.Order.where({ id: order.id }).update({
        status: 'BATAL',
      });

      for (const item of items) {
        const prod = await db.orm.public.Product.where({
          id: item.productId,
        }).first();
        if (prod) {
          await db.orm.public.Product.where({ id: prod.id }).update({
            stock: prod.stock + item.quantity,
          });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error('Webhook notification error:', err);
    return NextResponse.json({ error: 'Webhook handler failed' }, { status: 500 });
  }
}