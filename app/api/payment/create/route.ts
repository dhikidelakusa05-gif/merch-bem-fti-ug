import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import {
  expireStalePendingOrders,
  PAYMENT_TIMEOUT_MS,
} from '../../../../lib/expirePendingOrders';
import { checkRateLimit } from '../../../../lib/security';
import { generateLockedQrisDataUrl } from '../../../../lib/dynamicQris';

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

const ALLOWED_REGIONS = ['Depok', 'Karawaci', 'Kalimalang', 'Cengkareng'];

function sanitizeText(value: unknown, maxLength = 100): string {
  return String(value ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

function getRequestIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip')?.trim() || 'unknown-ip';
}

function buildOrderCode(
  npm: string,
  region: string,
  nextSequence: number
): string {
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
    const ip = getRequestIp(req);
    const limit = checkRateLimit(`checkout:${ip}`, 8, 5 * 60 * 1000);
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
    const {
      items,
      region,
      customerName,
      npm,
      kelas,
      whatsapp,
      notes,
    } = body as {
      items?: CheckoutItemPayload[];
      region?: string;
      customerName?: string;
      npm?: string;
      kelas?: string;
      whatsapp?: string;
      notes?: string;
    };

    if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
      return NextResponse.json(
        { error: 'Keranjang belanja kosong atau melebihi batas item.' },
        { status: 400 }
      );
    }

    const cleanName = sanitizeText(customerName, 100);
    const cleanNpm = sanitizeText(npm, 20).replace(/\D/g, '');
    const cleanKelas = sanitizeText(kelas, 20).toUpperCase();
    const cleanWa = sanitizeText(whatsapp, 25);
    const cleanRegion = sanitizeText(region, 30);
    const cleanNotes = sanitizeText(notes, 300);

    if (!cleanName || !cleanNpm || !cleanKelas || !cleanWa || !cleanRegion) {
      return NextResponse.json(
        { error: 'Lengkapi Nama, NPM, Kelas, Region, dan No. WhatsApp.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_REGIONS.includes(cleanRegion)) {
      return NextResponse.json(
        { error: 'Region pengambilan tidak valid.' },
        { status: 400 }
      );
    }

    if (cleanNpm.length < 7 || cleanNpm.length > 12) {
      return NextResponse.json(
        { error: 'Format NPM harus berupa 7–12 digit angka.' },
        { status: 400 }
      );
    }

    const waDigits = cleanWa.replace(/\D/g, '');
    if (waDigits.length < 10 || waDigits.length > 15) {
      return NextResponse.json(
        { error: 'Nomor WhatsApp tidak valid.' },
        { status: 400 }
      );
    }

    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    const useDemoFallback = process.env.DEMO_QRIS_FALLBACK === 'true';

    if (!serverKey && !useDemoFallback) {
      return NextResponse.json(
        { error: 'MIDTRANS_SERVER_KEY belum diatur di Vercel.' },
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

    for (const rawItem of items) {
      const qty = Math.floor(Number(rawItem.quantity) || 0);
      if (qty < 1 || qty > 10) {
        return NextResponse.json(
          { error: 'Jumlah pembelian per item harus antara 1–10 pcs.' },
          { status: 400 }
        );
      }

      const product = await db.orm.public.Product.where({
        id: Number(rawItem.productId),
      }).first();

      if (!product || !product.isActive) {
        return NextResponse.json(
          {
            error: `Produk "${sanitizeText(rawItem.name, 50) || 'Item'}" tidak tersedia.`,
          },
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

      totalAmount += product.price * qty;
      verifiedItems.push({
        productId: product.id,
        name: product.name,
        size: sanitizeText(rawItem.size || 'Standar', 30) || 'Standar',
        quantity: qty,
        price: product.price,
        currentStock: product.stock,
        isPreOrder: product.isPreOrder,
      });
    }

    const existingOrders = await db.orm.public.Order.all();
    const maxId = existingOrders.reduce(
      (max, o) => (o.id > max ? o.id : max),
      0
    );
    const orderCode = buildOrderCode(cleanNpm, cleanRegion, maxId + 1);

    let resolvedQrUrl: string | null = null;
    let midtransErrorMsg =
      'Channel QRIS Midtrans Production masih menunggu aktivasi (1-3 hari kerja).';

    if (serverKey) {
      try {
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
              first_name: cleanName,
              phone: cleanWa,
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
              (a: { name?: string; url?: string }) =>
                a.name === 'generate-qr-code'
            )
          : null;

        if (chargeRes.ok && qrAction?.url) {
          resolvedQrUrl = qrAction.url;
        } else {
          console.error('Midtrans QRIS charge failed:', chargeData);
          if (chargeData?.status_message) {
            midtransErrorMsg = chargeData.status_message;
          }
        }
      } catch (midtransErr) {
        console.error('Midtrans fetch error:', midtransErr);
      }
    }

    if (!resolvedQrUrl && useDemoFallback) {
      try {
        resolvedQrUrl = await generateLockedQrisDataUrl(totalAmount);
      } catch (qrErr) {
        console.error('Dynamic QRIS generation error:', qrErr);
        resolvedQrUrl = '/images/qris-fti-legacy.jpeg';
      }
    }

    if (!resolvedQrUrl) {
      return NextResponse.json(
        { error: midtransErrorMsg },
        { status: 502 }
      );
    }

    const createdOrder = await db.orm.public.Order.create({
      orderCode,
      customerName: cleanName,
      npm: cleanNpm,
      kelas: cleanKelas,
      whatsapp: cleanWa,
      deliveryMethod: `Region ${cleanRegion}`,
      notes: cleanNotes ? cleanNotes : null,
      totalAmount,
      status: 'PENDING',
      paymentProof: resolvedQrUrl,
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
      qrCodeUrl: resolvedQrUrl,
    });
  } catch (err) {
    console.error('Create order error:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat menyimpan pesanan.' },
      { status: 500 }
    );
  }
}