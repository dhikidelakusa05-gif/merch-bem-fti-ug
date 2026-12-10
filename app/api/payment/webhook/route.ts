import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const orderId = String(body.order_id ?? '').trim();
    const statusCode = String(body.status_code ?? '').trim();
    const grossAmount = String(body.gross_amount ?? '').trim();
    const signatureKey = String(body.signature_key ?? '').trim();
    const transactionStatus = String(body.transaction_status ?? '').trim();
    const fraudStatus = String(body.fraud_status ?? '').trim();

    if (!orderId || !statusCode || !grossAmount || !signatureKey) {
      return NextResponse.json(
        { error: 'Payload notifikasi Midtrans tidak lengkap.' },
        { status: 400 }
      );
    }

    const serverKey = process.env.MIDTRANS_SERVER_KEY || '';
    const expectedSignature = crypto
      .createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest('hex');

    if (signatureKey !== expectedSignature) {
      return NextResponse.json(
        { error: 'Signature Midtrans tidak valid.' },
        { status: 401 }
      );
    }

    const order = await db.orm.public.Order.where({
      orderCode: orderId,
    }).first();

    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }

    const isPaid =
      transactionStatus === 'settlement' ||
      (transactionStatus === 'capture' && fraudStatus !== 'challenge');

    const isCancelledOrExpired =
      transactionStatus === 'expire' ||
      transactionStatus === 'cancel' ||
      transactionStatus === 'deny';

    if (isPaid && order.status === 'PENDING') {
      await db.orm.public.Order.where({ id: order.id }).update({
        status: 'LUNAS',
      });

      await notifyAdminOrderPaid(order.id);
      revalidatePath('/admin');
      revalidatePath('/pesanan');
    } else if (isCancelledOrExpired && order.status === 'PENDING') {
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

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Midtrans webhook error:', err);
    return NextResponse.json(
      { error: 'Gagal memproses notifikasi Midtrans.' },
      { status: 500 }
    );
  }
}