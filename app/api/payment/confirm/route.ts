import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { verifySession } from '../../../../lib/session';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    const hasMidtransKey = Boolean(serverKey && !serverKey.includes('ISI_KEY'));

    // JALUR 1: HTTP Notification (Webhook) langsung dari server Midtrans
    if (body.signature_key && body.order_id && hasMidtransKey && serverKey) {
      const orderId = String(body.order_id);
      const statusCode = String(body.status_code || '');
      const grossAmount = String(body.gross_amount || '');
      const signatureKey = String(body.signature_key);

      const expectedSig = crypto
        .createHash('sha512')
        .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
        .digest('hex');

      const sigBuf = Buffer.from(signatureKey, 'utf8');
      const expectedBuf = Buffer.from(expectedSig, 'utf8');

      if (
        sigBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(sigBuf, expectedBuf)
      ) {
        return NextResponse.json(
          { error: 'Signature Midtrans tidak valid.' },
          { status: 401 }
        );
      }

      const txStatus = String(body.transaction_status || '');
      const fraudStatus = String(body.fraud_status || 'accept');
      const paymentType = String(body.payment_type || 'Midtrans');

      if (
        txStatus === 'settlement' ||
        (txStatus === 'capture' && fraudStatus === 'accept')
      ) {
        await db.orm.public.Order.where({ orderCode: orderId }).update({
          status: 'LUNAS',
          paymentProof: `Midtrans (${paymentType})`,
        });
      } else if (
        txStatus === 'cancel' ||
        txStatus === 'deny' ||
        txStatus === 'expire'
      ) {
        await db.orm.public.Order.where({ orderCode: orderId }).update({
          status: 'BATAL',
        });
      }

      revalidatePath('/admin');
      revalidatePath('/pesanan');
      return NextResponse.json({ success: true });
    }

    // JALUR 2: Callback dari browser setelah checkout
    const orderCode = String(body.orderCode || '').trim();
    const paymentMethod = String(body.paymentMethod || 'Transfer / QRIS').trim();

    if (!orderCode) {
      return NextResponse.json(
        { error: 'Order code tidak valid.' },
        { status: 400 }
      );
    }

    const order = await db.orm.public.Order.where({ orderCode }).first();
    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }

    // Jika Midtrans aktif, server wajib memverifikasi status pembayaran ke API Midtrans
    if (hasMidtransKey && serverKey) {
      const isSandbox = serverKey.startsWith('SB-');
      const statusUrl = isSandbox
        ? `https://api.sandbox.midtrans.com/v2/${encodeURIComponent(orderCode)}/status`
        : `https://api.midtrans.com/v2/${encodeURIComponent(orderCode)}/status`;

      const authHeader = Buffer.from(`${serverKey}:`).toString('base64');
      const verifyRes = await fetch(statusUrl, {
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
        cache: 'no-store',
      });

      if (!verifyRes.ok) {
        return NextResponse.json(
          { error: 'Pembayaran belum terverifikasi di Midtrans.' },
          { status: 403 }
        );
      }

      const statusData = await verifyRes.json();
      const txStatus = String(statusData.transaction_status || '');
      const fraudStatus = String(statusData.fraud_status || 'accept');
      const paidAmount = Math.round(Number(statusData.gross_amount || 0));

      const isPaid =
        (txStatus === 'settlement' ||
          (txStatus === 'capture' && fraudStatus === 'accept')) &&
        paidAmount === order.totalAmount;

      if (!isPaid) {
        return NextResponse.json(
          { error: 'Status transaksi belum lunas atau nominal tidak sesuai.' },
          { status: 403 }
        );
      }

      await db.orm.public.Order.where({ orderCode }).update({
        status: 'LUNAS',
        paymentProof: `Midtrans (${statusData.payment_type || paymentMethod})`,
      });

      revalidatePath('/admin');
      revalidatePath('/pesanan');
      return NextResponse.json({ success: true });
    }

    // JALUR 3: Mode tanpa Midtrans (Simulasi / Konfirmasi Transfer Manual)
    const cookieStore = await cookies();
    const userSession = verifySession<{ npm: string }>(
      cookieStore.get('user_session')?.value
    );
    const adminSession = verifySession<{ username: string }>(
      cookieStore.get('admin_session')?.value
    );

    if (!adminSession && userSession?.npm !== order.npm) {
      return NextResponse.json(
        { error: 'Akses ditolak untuk pesanan ini.' },
        { status: 403 }
      );
    }

    // Di production tanpa Midtrans, status ditahan di MENUNGGU_VERIFIKASI agar admin cek mutasi dulu
    const nextStatus =
      adminSession || process.env.NODE_ENV !== 'production'
        ? 'LUNAS'
        : 'MENUNGGU_VERIFIKASI';

    await db.orm.public.Order.where({ orderCode }).update({
      status: nextStatus,
      paymentProof: paymentMethod,
    });

    revalidatePath('/admin');
    revalidatePath('/pesanan');

    return NextResponse.json({ success: true, status: nextStatus });
  } catch (err) {
    console.error('Confirm payment error:', err);
    return NextResponse.json(
      { error: 'Gagal memperbarui status pembayaran.' },
      { status: 500 }
    );
  }
}