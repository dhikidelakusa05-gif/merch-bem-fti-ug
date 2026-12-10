import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';

function verifySignature(orderCode: string, incomingSig: string): boolean {
  const secret = process.env.SESSION_SECRET || 'fti-legacy-qris-secret';
  const expected = crypto
    .createHmac('sha256', secret)
    .update(orderCode)
    .digest('hex')
    .slice(0, 24);

  const a = Buffer.from(incomingSig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function renderHtml(title: string, badge: string, detail: string, isSuccess: boolean) {
  const accent = isSuccess ? '#16a34a' : '#dc2626';
  return new NextResponse(
    `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} - FTI Legacy</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; background: #09090b; color: #fafafa; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: #18181b; border: 1px solid #27272a; border-radius: 16px; max-width: 400px; width: 100%; padding: 28px 24px; text-align: center; }
    .badge { display: inline-block; background: ${accent}22; color: ${accent}; border: 1px solid ${accent}55; padding: 6px 14px; border-radius: 999px; font-weight: 700; font-size: 13px; margin-bottom: 14px; }
    h1 { font-size: 20px; margin: 0 0 10px; }
    p { color: #a1a1aa; font-size: 14px; line-height: 1.5; margin: 0 0 20px; }
    a { display: inline-block; background: #fafafa; color: #09090b; text-decoration: none; font-weight: 600; font-size: 14px; padding: 10px 18px; border-radius: 10px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${badge}</div>
    <h1>${title}</h1>
    <p>${detail}</p>
    <a href="/admin">Buka Dashboard Admin</a>
  </div>
</body>
</html>`,
    {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }
  );
}

export async function GET(req: NextRequest) {
  try {
    const code = String(req.nextUrl.searchParams.get('code') || '').trim();
    const sig = String(req.nextUrl.searchParams.get('sig') || '').trim();

    if (!code || !sig || !verifySignature(code, sig)) {
      return renderHtml('Link Tidak Valid', 'DITOLAK', 'Signature link konfirmasi tidak cocok atau rusak.', false);
    }

    const order = await db.orm.public.Order.where({ orderCode: code }).first();
    if (!order) {
      return renderHtml('Pesanan Tidak Ditemukan', '404', `Order ${code} tidak ada di database.`, false);
    }

    if (order.status === 'LUNAS') {
      return renderHtml(
        'Sudah Berstatus LUNAS',
        'LUNAS',
        `Pesanan ${order.orderCode} (Rp ${order.totalAmount.toLocaleString('id-ID')}) sudah dikonfirmasi sebelumnya.`,
        true
      );
    }

    if (order.status === 'BATAL') {
      return renderHtml(
        'Pesanan Sudah Dibatalkan',
        'BATAL',
        `Pesanan ${order.orderCode} sudah berstatus BATAL dan stok telah dikembalikan.`,
        false
      );
    }

    await db.orm.public.Order.where({ id: order.id }).update({
      status: 'LUNAS',
      paymentProof: 'QRIS GoPay Merchant (Verified 1-Klik)',
    });

    await notifyAdminOrderPaid(order.id);
    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath('/pesanan');

    return renderHtml(
      'Pembayaran Dikonfirmasi!',
      'LUNAS ✅',
      `Order ${order.orderCode} sebesar Rp ${order.totalAmount.toLocaleString('id-ID')} resmi LUNAS. Layar pembeli otomatis berubah sekarang.`,
      true
    );
  } catch (err) {
    console.error('Confirm payment error:', err);
    return renderHtml('Terjadi Kesalahan', 'ERROR', 'Gagal memperbarui status pesanan di database.', false);
  }
}