import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import {
  expireStalePendingOrders,
  PAYMENT_TIMEOUT_MS,
} from '../../../../lib/expirePendingOrders';
import {
  checkRateLimit,
  getClientIp,
  sanitizePlainText,
  validateCheckoutBuyer,
} from '../../../../lib/security';

type CheckoutItemPayload = {
  productId: number;
  name?: string;
  price?: number;
  size?: string;
  quantity: number;
};

const REGION_CODES: Record<string, string> = {
  Depok: 'DPK',
  Karawaci: 'KRC',
  Kalimalang: 'KLM',
  Cengkareng: 'CGK',
};

function buildOrderCode(npm: string, region: string, nextSequence: number): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).formatToParts(new Date());

  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';

  const npmPrefix = npm.replace(/\D/g, '').slice(0, 3) || '000';
  const regionCode = REGION_CODES[region] ?? 'DPK';

  return `${day}${month}${year}-${npmPrefix}${regionCode}-${nextSequence}`;
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit(`checkout:${ip}`, 3, 5 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan checkout. Coba lagi dalam ${limit.retryAfterSec} detik.`,
        },
        { status: 429 }
      );
    }

    await expireStalePendingOrders();

    const body = await req.json();
    const rawItems = body?.items as CheckoutItemPayload[] | undefined;

    if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > 10) {
      return NextResponse.json(
        { error: 'Jumlah jenis item di keranjang tidak valid.' },
        { status: 400 }
      );
    }

    const customerName = sanitizePlainText(body?.customerName, 60);
    const npm = sanitizePlainText(body?.npm, 12);
    const kelas = sanitizePlainText(body?.kelas, 8).toUpperCase();
    const whatsapp = sanitizePlainText(body?.whatsapp, 16).replace(/[\s-]/g, '');
    const region = sanitizePlainText(body?.region, 20);
    const notes = sanitizePlainText(body?.notes, 200);

    const validationError = validateCheckoutBuyer({
      customerName,
      npm,
      kelas,
      whatsapp,
      region,
    });
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }

    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      return NextResponse.json(
        { error: 'MIDTRANS_SERVER_KEY belum diatur di server.' },
        { status: 500 }
      );
    }

    const verifiedItems: {
      productId: number;
      name: string;
      size: string;
      quantity: number;
      price: number;
      currentStock: number;
      isPreOrder: boolean;
    }[] = [];

    let totalAmount = 0;

    for (const rawItem of rawItems) {
      const productId = Number(rawItem.productId);
      const qty = Math.floor(Number(rawItem.quantity));

      if (!Number.isInteger(productId) || productId <= 0 || !Number.isInteger(qty) || qty < 1 || qty > 5) {
        return NextResponse.json(
          { error: 'Maksimal pembelian adalah 5 pcs per item.' },
          { status: 400 }
        );
      }

      const product = await db.orm.public.Product.where({
        id: productId,
      }).first();

      if (!product || !product.isActive) {
        return NextResponse.json(
          { error: 'Produk yang dipilih tidak tersedia.' },
          { status: 400 }
        );
      }

      if (!product.isPreOrder && product.stock < qty) {
        return NextResponse.json(
          {
            error: `Stok "${product.name}" tidak mencukupi (tersisa ${product.stock} pcs).`,
          },
          { status: 400 }
        );
      }

      const cleanSize = sanitizePlainText(rawItem.size || 'Standar', 15) || 'Standar';

      totalAmount += product.price * qty;
      verifiedItems.push({
        productId: product.id,
        name: product.name,
        size: cleanSize,
        quantity: qty,
        price: product.price,
        currentStock: product.stock,
        isPreOrder: product.isPreOrder,
      });
    }

    const existingOrders = await db.orm.public.Order.all();
    const maxId = existingOrders.reduce((max, o) => (o.id > max ? o.id : max), 0);
    const orderCode = buildOrderCode(npm, region, maxId + 1);

    const isProduction = process.env.MIDTRANS_IS_PRODUCTION === 'true';
    const midtransBaseUrl = isProduction
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com';
    const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;

    const chargeRes = await fetch(`${midtransBaseUrl}/v2/charge`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({
        payment_type: 'qris',
        transaction_details: {
          order_id: orderCode,
          gross_amount: totalAmount,
        },
        customer_details: {
          first_name: customerName,
          phone: whatsapp,
        },
        item_details: verifiedItems.map((item) => ({
          id: String(item.productId),
          price: item.price,
          quantity: item.quantity,
          name: `${item.name} (${item.size})`.slice(0, 50),
        })),
        custom_expiry: {
          expiry_duration: 10,
          unit: 'minute',
        },
      }),
    });

    const chargeData = await chargeRes.json();
    const qrAction = Array.isArray(chargeData.actions)
      ? chargeData.actions.find(
          (a: { name?: string; url?: string }) => a.name === 'generate-qr-code'
        )
      : null;

    if (!chargeRes.ok || !qrAction?.url) {
      return NextResponse.json(
        {
          error:
            chargeData.status_message ||
            'Channel QRIS Midtrans Production masih menunggu aktivasi.',
        },
        { status: 502 }
      );
    }

    const createdOrder = await db.orm.public.Order.create({
      orderCode,
      customerName,
      npm,
      kelas,
      whatsapp,
      deliveryMethod: `Region ${region}`,
      notes: notes || null,
      totalAmount,
      status: 'PENDING',
      paymentProof: qrAction.url,
    });

    for (const item of verifiedItems) {
      await db.orm.public.OrderItem.create({
        orderId: createdOrder.id,
        productId: item.productId,
        size: item.size,
        quantity: item.quantity,
        price: item.price,
      });

      const updatedStock = Math.max(0, item.currentStock - item.quantity);
      await db.orm.public.Product.where({ id: item.productId }).update({
        stock: updatedStock,
      });
    }

    const expiresAt = new Date(
      createdOrder.createdAt.getTime() + PAYMENT_TIMEOUT_MS
    ).toISOString();

    revalidatePath('/');
    revalidatePath('/admin');
    revalidatePath('/pesanan');

    return NextResponse.json({
      success: true,
      orderCode,
      totalAmount,
      expiresAt,
      qrCodeUrl: qrAction.url,
    });
  } catch (err) {
    console.error('Create order error:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memproses pesanan.' },
      { status: 500 }
    );
  }
}