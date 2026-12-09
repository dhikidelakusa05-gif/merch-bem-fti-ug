import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';

function extractRupiahAmount(text: string): number | null {
  // Mencocokkan format seperti "Rp 20.000", "Rp20.000", atau "IDR 20,000"
  const match = text.match(/(?:rp|idr)\.?\s*([\d.,]+)/i);
  if (!match) return null;
  const digitsOnly = match[1].replace(/[^\d]/g, '');
  const parsed = Number(digitsOnly);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const secret = String(body.secret ?? '');
    const expectedSecret = process.env.QRIS_WEBHOOK_SECRET || 'fti-legacy-qris-2026';

    if (secret !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rawText = String(body.text ?? body.message ?? '');
    const explicitAmount = Number(body.amount);
    const detectedAmount =
      Number.isFinite(explicitAmount) && explicitAmount > 0
        ? explicitAmount
        : extractRupiahAmount(rawText);

    if (!detectedAmount) {
      return NextResponse.json(
        { error: 'Nominal pembayaran tidak terbaca.' },
        { status: 400 }
      );
    }

    // Cari pesanan PENDING terbaru dengan nominal yang sama persis
    const allOrders = await db.orm.public.Order.all();
    const matchedOrder = allOrders
      .filter((o) => o.status === 'PENDING' && o.totalAmount === detectedAmount)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];

    if (!matchedOrder) {
      return NextResponse.json(
        { error: 'Tidak ada pesanan PENDING dengan nominal tersebut.' },
        { status: 404 }
      );
    }

    await db.orm.public.Order.where({ id: matchedOrder.id }).update({
      status: 'LUNAS',
    });

    await notifyAdminOrderPaid(matchedOrder.id);

    revalidatePath('/admin');
    revalidatePath('/pesanan');

    return NextResponse.json({
      success: true,
      orderCode: matchedOrder.orderCode,
      status: 'LUNAS',
    });
  } catch (err) {
    console.error('QRIS webhook error:', err);
    return NextResponse.json(
      { error: 'Gagal memproses notifikasi pembayaran.' },
      { status: 500 }
    );
  }
}