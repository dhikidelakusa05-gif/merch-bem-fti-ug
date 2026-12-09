import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../prisma/db';

const MIDTRANS_BASE_URL =
  process.env.MIDTRANS_IS_PRODUCTION === 'true'
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

export async function POST(req: NextRequest) {
  try {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      return NextResponse.json(
        { error: 'Konfigurasi payment gateway belum lengkap.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const orderCode = String(body?.orderCode || '').trim();

    if (!orderCode) {
      return NextResponse.json(
        { error: 'Kode pesanan wajib disertakan.' },
        { status: 400 }
      );
    }

    // Ambil data pesanan & nominal asli langsung dari database
    const order = await db.orm.public.Order.where({ orderCode }).first();
    if (!order) {
      return NextResponse.json(
        { error: 'Pesanan tidak ditemukan.' },
        { status: 404 }
      );
    }

    if (order.status === 'LUNAS') {
      return NextResponse.json(
        { error: 'Pesanan ini sudah dibayar lunas.' },
        { status: 400 }
      );
    }

    // Jika snapToken sudah pernah dibuat sebelumnya, gunakan ulang
    if (order.snapToken) {
      return NextResponse.json({
        token: order.snapToken,
        orderCode: order.orderCode,
      });
    }

    const orderItems = await db.orm.public.OrderItem.where({
      orderId: order.id,
    }).all();
    const products = await db.orm.public.Product.all();
    const productMap = new Map(products.map((p) => [p.id, p.name]));

    const itemDetails = orderItems.map((item) => ({
      id: String(item.productId),
      price: item.price,
      quantity: item.quantity,
      name: `${productMap.get(item.productId) ?? 'Merchandise FTI'}${
        item.size ? ` (${item.size})` : ''
      }`.slice(0, 50),
    }));

    const authString = Buffer.from(`${serverKey}:`).toString('base64');

    const midtransRes = await fetch(MIDTRANS_BASE_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${authString}`,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: order.orderCode,
          gross_amount: order.totalAmount,
        },
        item_details: itemDetails,
        customer_details: {
          first_name: order.customerName,
          phone: order.whatsapp,
        },
      }),
    });

    const midtransData = await midtransRes.json();

    if (!midtransRes.ok || !midtransData.token) {
      console.error('Midtrans Snap error:', midtransData);
      return NextResponse.json(
        { error: 'Gagal membuat sesi pembayaran Midtrans.' },
        { status: 502 }
      );
    }

    // Simpan hanya snapToken (tidak pernah menyimpan nomor kartu/PIN/OTP)
    await db.orm.public.Order.where({ id: order.id }).update({
      snapToken: midtransData.token,
    });

    return NextResponse.json({
      token: midtransData.token,
      redirectUrl: midtransData.redirect_url,
    });
  } catch (err) {
    console.error('Create payment error:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan pada server pembayaran.' },
      { status: 500 }
    );
  }
}