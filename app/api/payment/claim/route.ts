import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../prisma/db';

function signOrderCode(orderCode: string): string {
  const secret = process.env.SESSION_SECRET || 'fti-legacy-qris-secret';
  return crypto
    .createHmac('sha256', secret)
    .update(orderCode)
    .digest('hex')
    .slice(0, 24);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const orderCode = String(body?.orderCode || '').trim();

    if (!orderCode) {
      return NextResponse.json({ error: 'Kode pesanan wajib diisi' }, { status: 400 });
    }

    const order = await db.orm.public.Order.where({ orderCode }).first();
    if (!order) {
      return NextResponse.json({ error: 'Pesanan tidak ditemukan' }, { status: 404 });
    }

    if (order.status === 'LUNAS') {
      return NextResponse.json({ ok: true, status: 'LUNAS' });
    }

    const items = await db.orm.public.OrderItem.where({ orderId: order.id }).all();
    const itemLines: string[] = [];

    for (const item of items) {
      const prod = await db.orm.public.Product.where({ id: item.productId }).first();
      const name = prod?.name || `Produk #${item.productId}`;
      itemLines.push(`• ${name} [${item.size}] (${item.quantity}x)`);
    }

    await db.orm.public.Order.where({ id: order.id }).update({
      paymentProof: 'Menunggu Konfirmasi 1-Klik (QRIS)',
    });

    const sig = signOrderCode(order.orderCode);
    const origin = req.nextUrl.origin;
    const confirmUrl = `${origin}/api/payment/confirm?code=${encodeURIComponent(order.orderCode)}&sig=${sig}`;

    const fonnteToken = process.env.FONNTE_TOKEN;
    const adminWa = process.env.ADMIN_WA_NUMBER;

    if (fonnteToken && adminWa) {
      const formattedTotal = `Rp ${order.totalAmount.toLocaleString('id-ID')}`;
      const message = [
        `🔔 *PEMBELI KLAIM BAYAR QRIS*`,
        ``,
        `Kode Order: *${order.orderCode}*`,
        `Nominal Transfer: *${formattedTotal}*`,
        `Pembeli: ${order.customerName} (${order.npm} - ${order.kelas})`,
        `Region / WA: ${order.deliveryMethod} | ${order.whatsapp}`,
        ``,
        `*Item Pesanan:*`,
        ...(itemLines.length > 0 ? itemLines : ['• Lihat detail di dashboard admin']),
        ``,
        `Cek notif masuk di *GoPay Merchant* sesuai nominal di atas, lalu tap link ini untuk langsung ubah status jadi *LUNAS*:`,
        confirmUrl,
      ].join('\n');

      await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: fonnteToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          target: adminWa,
          message,
        }),
      });
    }

    return NextResponse.json({ ok: true, status: 'CLAIMED' });
  } catch (err) {
    console.error('Claim payment error:', err);
    return NextResponse.json({ error: 'Gagal mengirim konfirmasi pembayaran' }, { status: 500 });
  }
}