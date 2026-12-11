import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { notifyAdminOrderPaid } from '../../../../lib/notifyAdminBot';
import { checkRateLimit } from '../../../../lib/security';

function getRequestIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip')?.trim() || 'unknown-ip';
}

function isAuthorized(req: NextRequest): boolean {
  const expectedSecret = (
    process.env.GOPAY_WEBHOOK_SECRET ||
    process.env.DEMO_CONFIRM_KEY ||
    ''
  ).trim();

  if (!expectedSecret) return false;

  const queryKey = String(req.nextUrl.searchParams.get('key') || '').trim();
  const authHeader = String(req.headers.get('authorization') || '').trim();
  const bearerKey = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : authHeader;

  const incomingKey = queryKey || bearerKey;
  if (!incomingKey || incomingKey.length !== expectedSecret.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(expectedSecret, 'utf8'),
    Buffer.from(incomingKey, 'utf8')
  );
}

function extractAmountFromText(text: string): number | null {
  const match = text.match(/rp\.?\s*([\d.,]+)/i);
  if (!match?.[1]) return null;

  const withoutDecimals = match[1].replace(/[.,]00$/, '');
  const digitsOnly = withoutDecimals.replace(/\D/g, '');
  const amount = parseInt(digitsOnly, 10);

  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

async function confirmMatchingOrder(params: {
  amount?: number | null;
  orderCode?: string | null;
}) {
  const allOrders = await db.orm.public.Order.all();
  const pendingOrders = allOrders
    .filter((o) => o.status === 'PENDING')
    .sort((a, b) => b.id - a.id);

  if (pendingOrders.length === 0) {
    return null;
  }

  let targetOrder = null;

  if (params.orderCode) {
    targetOrder =
      pendingOrders.find(
        (o) => o.orderCode.toLowerCase() === params.orderCode!.toLowerCase()
      ) || null;
  } else if (params.amount && params.amount > 0) {
    targetOrder =
      pendingOrders.find((o) => o.totalAmount === params.amount) || null;
  } else {
    targetOrder = pendingOrders[0];
  }

  if (!targetOrder) {
    return null;
  }

  await db.orm.public.Order.where({ id: targetOrder.id }).update({
    status: 'LUNAS',
    paymentProof: 'QRIS GoPay Merchant (Auto-Verified)',
  });

  await notifyAdminOrderPaid(targetOrder.id);

  revalidatePath('/');
  revalidatePath('/admin');
  revalidatePath('/pesanan');

  return targetOrder;
}

export async function POST(req: NextRequest) {
  const ip = getRequestIp(req);
  const limit = checkRateLimit(`gopay-webhook:${ip}`, 20, 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const rawText = String(
      body?.text || body?.message || body?.notification || ''
    );
    const explicitAmount = Number(body?.amount || 0);
    const orderCode = String(body?.orderCode || '').trim() || null;

    const detectedAmount =
      explicitAmount > 0 ? explicitAmount : extractAmountFromText(rawText);

    if (!detectedAmount && !orderCode) {
      return NextResponse.json(
        { received: true, ignored: 'Nominal tidak ditemukan pada notifikasi.' },
        { status: 200 }
      );
    }

    const updatedOrder = await confirmMatchingOrder({
      amount: detectedAmount,
      orderCode,
    });

    if (!updatedOrder) {
      return NextResponse.json({
        received: true,
        matched: false,
        message: 'Tidak ada pesanan PENDING dengan nominal tersebut.',
      });
    }

    return NextResponse.json({
      received: true,
      matched: true,
      orderCode: updatedOrder.orderCode,
      customerName: updatedOrder.customerName,
      totalAmount: updatedOrder.totalAmount,
      status: 'LUNAS',
    });
  } catch (err) {
    console.error('GoPay webhook error:', err);
    return NextResponse.json(
      { error: 'Gagal memproses notifikasi pembayaran.' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const ip = getRequestIp(req);
  const limit = checkRateLimit(`gopay-webhook-get:${ip}`, 15, 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const orderCode =
    String(req.nextUrl.searchParams.get('orderCode') || '').trim() || null;
  const amountParam = Number(req.nextUrl.searchParams.get('amount') || 0);

  const updatedOrder = await confirmMatchingOrder({
    amount: amountParam > 0 ? amountParam : null,
    orderCode,
  });

  if (!updatedOrder) {
    return NextResponse.json({
      success: false,
      message: 'Tidak ada pesanan PENDING yang cocok.',
    });
  }

  return NextResponse.json({
    success: true,
    orderCode: updatedOrder.orderCode,
    customerName: updatedOrder.customerName,
    totalAmount: updatedOrder.totalAmount,
    status: 'LUNAS',
  });
}