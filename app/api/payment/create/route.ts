import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { db } from '../../../../prisma/db';
import { verifySession } from '../../../../lib/session';

type CheckoutItemInput = {
  productId: number;
  size: string;
  quantity: number;
};

type UserSessionPayload = {
  id: number;
  npm: string;
  name: string;
};

const ALLOWED_REGIONS = ['Depok', 'Karawaci', 'Kalimalang', 'Cengkareng'] as const;

const REGION_CODES: Record<string, string> = {
  Kalimalang: 'KLM',
  Depok: 'DPK',
  Cengkareng: 'CGK',
  Karawaci: 'KRC',
};

function buildBaseOrderCode(npm: string, region: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date());

  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const ddmmyyyy = `${day}${month}${year}`;

  const npmDigits = String(npm || '').replace(/\D/g, '');
  const npmPrefix = (npmDigits.slice(0, 3) || '000').padEnd(3, '0');
  const regionCode = REGION_CODES[region] || 'DPK';

  return `${ddmmyyyy}-${npmPrefix}${regionCode}`;
}

export async function POST(req: Request) {
  try {
    const cookieStore = await cookies();
    const userSession = verifySession<UserSessionPayload>(
      cookieStore.get('user_session')?.value
    );

    if (!userSession?.npm) {
      return NextResponse.json(
        { error: 'Sesi login tidak valid. Silakan masuk dengan NPM terlebih dahulu.' },
        { status: 401 }
      );
    }

    const body = await req.json();
    const {
      items,
      region,
      customerName,
      kelas,
      whatsapp,
      notes,
    }: {
      items: CheckoutItemInput[];
      region: string;
      customerName: string;
      kelas: string;
      whatsapp: string;
      notes?: string;
    } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Keranjang belanja masih kosong.' },
        { status: 400 }
      );
    }

    const cleanName = String(customerName || '').trim();
    const cleanKelas = String(kelas || '').trim().toUpperCase();
    const cleanWhatsapp = String(whatsapp || '').trim();
    const cleanRegion = ALLOWED_REGIONS.includes(
      region as (typeof ALLOWED_REGIONS)[number]
    )
      ? region
      : 'Depok';
    const cleanNotes = notes ? String(notes).trim().slice(0, 300) : null;

    if (!cleanName || !cleanKelas || !cleanWhatsapp) {
      return NextResponse.json(
        { error: 'Nama, Kelas, dan WhatsApp wajib diisi.' },
        { status: 400 }
      );
    }

    // Validasi setiap item & ambil harga asli langsung dari database Neon
    const verifiedItems: {
      productId: number;
      name: string;
      price: number;
      size: string;
      quantity: number;
      isPreOrder: boolean;
      currentStock: number;
    }[] = [];

    for (const rawItem of items) {
      const productId = Number(rawItem.productId);
      const quantity = Number(rawItem.quantity);
      const size = String(rawItem.size || 'Standar').trim().slice(0, 20);

      if (!Number.isInteger(productId) || productId <= 0) {
        return NextResponse.json(
          { error: 'ID produk tidak valid.' },
          { status: 400 }
        );
      }

      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return NextResponse.json(
          { error: 'Jumlah pembelian tiap produk harus antara 1 sampai 50.' },
          { status: 400 }
        );
      }

      const product = await db.orm.public.Product.where({ id: productId }).first();

      if (!product || !product.isActive) {
        return NextResponse.json(
          { error: 'Salah satu produk sudah tidak tersedia di katalog.' },
          { status: 400 }
        );
      }

      if (!product.isPreOrder && product.stock < quantity) {
        return NextResponse.json(
          {
            error: `Stok "${product.name}" tidak mencukupi (tersisa ${product.stock}).`,
          },
          { status: 400 }
        );
      }

      verifiedItems.push({
        productId: product.id,
        name: product.name,
        price: product.price,
        size,
        quantity,
        isPreOrder: product.isPreOrder,
        currentStock: product.stock,
      });
    }

    const totalAmount = verifiedItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    // Format kode pesanan: DDMMYYYY-3DigitNPM+KodeRegion (contoh: 03122026-504DPK)
    const baseOrderCode = buildBaseOrderCode(userSession.npm, cleanRegion);
    let orderCode = baseOrderCode;
    let sequence = 2;

    while (await db.orm.public.Order.where({ orderCode }).first()) {
      orderCode = `${baseOrderCode}-${sequence}`;
      sequence++;
    }

    const createdOrder = await db.orm.public.Order.create({
      orderCode,
      customerName: cleanName,
      npm: userSession.npm,
      kelas: cleanKelas,
      whatsapp: cleanWhatsapp,
      deliveryMethod: cleanRegion,
      notes: cleanNotes,
      totalAmount,
      status: 'PENDING',
    });

    const orderId =
      createdOrder?.id ??
      (await db.orm.public.Order.where({ orderCode }).first())?.id;

    if (!orderId) {
      return NextResponse.json(
        { error: 'Gagal menyimpan pesanan ke database.' },
        { status: 500 }
      );
    }

    for (const item of verifiedItems) {
      await db.orm.public.OrderItem.create({
        orderId,
        productId: item.productId,
        size: item.size,
        quantity: item.quantity,
        price: item.price,
      });

      if (!item.isPreOrder || item.currentStock >= item.quantity) {
        await db.orm.public.Product.where({ id: item.productId }).update({
          stock: Math.max(0, item.currentStock - item.quantity),
        });
      }
    }

    // Jika MIDTRANS_SERVER_KEY tersedia di .env, minta Snap Token asli ke Midtrans
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    let snapToken: string | null = null;

    if (serverKey && !serverKey.includes('ISI_KEY')) {
      const isSandbox = serverKey.startsWith('SB-');
      const snapBaseUrl = isSandbox
        ? 'https://app.sandbox.midtrans.com/snap/v1/transactions'
        : 'https://app.midtrans.com/snap/v1/transactions';

      const authHeader = Buffer.from(`${serverKey}:`).toString('base64');
      const midtransRes = await fetch(snapBaseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
        body: JSON.stringify({
          transaction_details: {
            order_id: orderCode,
            gross_amount: totalAmount,
          },
          customer_details: {
            first_name: cleanName,
            phone: cleanWhatsapp,
          },
          item_details: verifiedItems.map((i) => ({
            id: String(i.productId),
            price: i.price,
            quantity: i.quantity,
            name: `${i.name} (${i.size})`.slice(0, 50),
          })),
        }),
      });

      if (midtransRes.ok) {
        const snapData = await midtransRes.json();
        snapToken = snapData.token || null;
        if (snapToken) {
          await db.orm.public.Order.where({ id: orderId }).update({ snapToken });
        }
      }
    }

    return NextResponse.json({
      orderId,
      orderCode,
      totalAmount,
      snapToken,
    });
  } catch (err) {
    console.error('Create payment error:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memproses transaksi.' },
      { status: 500 }
    );
  }
}