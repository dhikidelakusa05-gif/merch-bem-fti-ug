import { NextResponse } from 'next/server';
import { db } from '../../../../../prisma/db';

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const productId = Number(id);
    const body = await req.json();

    if (!productId) {
      return NextResponse.json(
        { error: 'ID produk tidak valid' },
        { status: 400 }
      );
    }

    await db.orm.public.Product.where({ id: productId }).update({
      ...(typeof body.price === 'number' && { price: body.price }),
      ...(typeof body.stock === 'number' && { stock: body.stock }),
      ...(typeof body.isPreOrder === 'boolean' && {
        isPreOrder: body.isPreOrder,
      }),
      ...(typeof body.isActive === 'boolean' && { isActive: body.isActive }),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Update product API error:', error);
    return NextResponse.json(
      { error: 'Gagal memperbarui data produk' },
      { status: 500 }
    );
  }
}