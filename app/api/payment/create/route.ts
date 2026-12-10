import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import {
  expireStalePendingOrders,
  PAYMENT_TIMEOUT_MS,
} from '../../../../lib/expirePendingOrders';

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
    // Bebaskan stok dari pesanan PENDING yang sudah lewat 10 menit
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
      paymentMethod,
    } = body as {
      items?: CheckoutItemPayload[];
      region?: string;
      customerName?: string;
      npm?: string;
      kelas?: string;
      whatsapp?: string;
      notes?: string;
      paymentMethod?: string;
    };

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Keranjang belanja masih kosong.' },
        { status: 400 }
      );
    }

    if (
      !customerName?.trim() ||
      !npm?.trim() ||
      !kelas?.trim() ||
      !whatsapp?.trim() ||
      !region?.trim()
    ) {
      return NextResponse.json(
        { error: 'Lengkapi Nama, NPM, Kelas, Region, dan No. WhatsApp.' },
        { status: 400 }
      );
    }

    // Validasi produk & stok di database
    const verifiedItems: {
      productId: number;
      size: string;
      quantity: number;
      price: number;
      currentStock: number;
      isPreOrder: boolean;
    }[] = [];

    let totalAmount = 0;

    for (const rawItem of items) {
      const qty = Math.max(1, Math.floor(Number(rawItem.quantity) || 1));
      const product = await db.orm.public.Product.where({
        id: Number(rawItem.productId),
      }).first();

      if (!product || !product.isActive) {
        return NextResponse.json(
          { error: `Produk "${rawItem.name ?? 'Item'}" tidak tersedia.` },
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
        size: (rawItem.size || 'Standar').trim(),
        quantity: qty,
        price: product.price,
        currentStock: product.stock,
        isPreOrder: product.isPreOrder,
      });
    }

    // Buat kode pesanan unik berurutan (format: DDMMYYYY-504DPK-12)
    const existingOrders = await db.orm.public.Order.all();
    const maxId = existingOrders.reduce((max, o) => (o.id > max ? o.id : max), 0);
    const orderCode = buildOrderCode(npm.trim(), region.trim(), maxId + 1);

    // Simpan pesanan baru dengan status PENDING (batas bayar 10 menit)
    const createdOrder = await db.orm.public.Order.create({
      orderCode,
      customerName: customerName.trim(),
      npm: npm.trim(),
      kelas: kelas.trim().toUpperCase(),
      whatsapp: whatsapp.trim(),
      deliveryMethod: `Region ${region.trim()}`,
      notes: notes?.trim() ? notes.trim() : null,
      totalAmount,
      status: 'PENDING',
      paymentProof: paymentMethod?.trim() || 'QRIS GoPay Merchant',
    });

    // Simpan rincian item & tahan stok sementara selama 10 menit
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
    });
  } catch (err) {
    console.error('Create order error:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat menyimpan pesanan.' },
      { status: 500 }
    );
  }
}