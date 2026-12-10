import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const orderId = String(body?.order_id || '').trim();
    const statusCode = String(body?.status_code || '').trim();
    const grossAmount = String(body?.gross_amount || '').trim();
    const incomingSignature = String(body?.signature_key || '').trim();
    const transactionStatus = String(body?.transaction_status || '').trim();
    const fraudStatus = String(body?.fraud_status || '').trim();

    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey || !orderId) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const expectedSignature = crypto
      .createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest('hex');

    if (incomingSignature !== expectedSignature) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    }

    const order = await db.orm.public.Order.where({
      orderCode: orderId,
    }).first();

    if (!order) {
      return NextResponse.json({ received: true, note: 'Order not found' });
    }

    const isPaid =
      transactionStatus === 'settlement' ||
      (transactionStatus === 'capture' && fraudStatus !== 'deny');

    const isFailed =
      transactionStatus === 'expire' ||
      transactionStatus === 'cancel' ||
      transactionStatus === 'deny';

    if (isPaid && order.status !== 'LUNAS') {
      await db.orm.public.Order.where({ id: order.id }).update({
        status: 'LUNAS',
        paymentProof: 'QRIS Midtrans (Auto-Verified)',
      });

      await notifyAdminOrderPaid(order.id);
      revalidatePath('/');
      revalidatePath('/admin');
      revalidatePath('/pesanan');
    } else if (isFailed && order.status === 'PENDING') {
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

      revalidatePath('/');
      revalidatePath('/admin');
      revalidatePath('/pesanan');
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error('Midtrans notification error:', err);
    return NextResponse.json(
      { error: 'Webhook processing failed' },
      { status: 500 }
    );
  }
}