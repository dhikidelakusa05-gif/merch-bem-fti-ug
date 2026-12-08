import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { db } from '../../../../prisma/db';
import { verifySession } from '../../../../lib/session';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const orderCode = String(body.orderCode || '').trim();
    const paymentMethod = String(
      body.paymentMethod || 'QRIS GoPay Merchant'
    ).trim();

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

    await db.orm.public.Order.where({ orderCode }).update({
      status: 'LUNAS',
      paymentProof: paymentMethod,
    });

    revalidatePath('/admin');
    revalidatePath('/pesanan');

    return NextResponse.json({ success: true, status: 'LUNAS' });
  } catch (err) {
    console.error('Confirm payment error:', err);
    return NextResponse.json(
      { error: 'Gagal memperbarui status pembayaran.' },
      { status: 500 }
    );
  }
}