'use server';

import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '../../prisma/db';
import { signSession, verifySession } from '../../lib/session';

export type ActionState = {
  error?: string;
  success?: string;
} | null;

type AdminSessionPayload = {
  id: number;
  username: string;
  name: string;
};

async function requireAdmin(): Promise<AdminSessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get('admin_session')?.value;
  return verifySession<AdminSessionPayload>(token);
}

// 1. Proses Login Admin
export async function loginAdmin(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const username = String(formData.get('username') || '').trim();
  const password = String(formData.get('password') || '');

  if (!username || !password) {
    return { error: 'Username dan password wajib diisi.' };
  }

  let isAuthenticated = false;

  try {
    const admin = await db.orm.public.Admin.where({ username }).first();

    if (!admin) {
      return { error: 'Username tidak ditemukan.' };
    }

    const passwordMatch = await bcrypt.compare(password, admin.password);
    if (!passwordMatch) {
      return { error: 'Password salah.' };
    }

    const cookieStore = await cookies();
    cookieStore.set(
      'admin_session',
      signSession({ id: admin.id, username: admin.username, name: admin.name }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24,
      }
    );

    isAuthenticated = true;
  } catch (err) {
    console.error('Login error:', err);
    return { error: 'Terjadi kesalahan koneksi ke database.' };
  }

  if (isAuthenticated) {
    redirect('/admin');
  }

  return null;
}

// 2. Proses Logout Admin
export async function logoutAdmin() {
  const cookieStore = await cookies();
  cookieStore.delete('admin_session');
  redirect('/admin/login');
}

// 3. Tambah Produk Baru ke Database Neon
export async function createProduct(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const admin = await requireAdmin();
  if (!admin) {
    return { error: 'Sesi admin tidak valid. Silakan login ulang.' };
  }

  const name = String(formData.get('name') || '').trim();
  const description = String(formData.get('description') || '').trim();
  const category = String(formData.get('category') || 'Apparel').trim();
  const price = Number(formData.get('price') || 0);
  const stock = Number(formData.get('stock') || 0);
  const imageUrl =
    String(formData.get('imageUrl') || '').trim() || '/images/placeholder.jpg';
  const isPreOrder = formData.get('isPreOrder') === 'on';

  if (!name || price <= 0) {
    return { error: 'Nama produk dan harga (lebih dari 0) wajib diisi.' };
  }

  if (imageUrl.length > 4_200_000) {
    return {
      error:
        'Ukuran gambar terlalu besar (maksimal 3 MB). Gunakan file yang lebih ringan.',
    };
  }

  const baseSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  const slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;

  try {
    await db.orm.public.Product.create({
      name,
      slug,
      description,
      price,
      stock,
      category,
      imageUrl,
      isPreOrder,
      isActive: true,
    });

    revalidatePath('/admin');
    revalidatePath('/');
    return { success: `Produk "${name}" berhasil ditambahkan!` };
  } catch (err) {
    console.error('Create product error:', err);
    return { error: 'Gagal menyimpan produk ke database.' };
  }
}

// 4. Ubah Status Aktif / Sembunyikan Produk di Katalog
export async function toggleProductStatus(formData: FormData) {
  const admin = await requireAdmin();
  if (!admin) return;

  const id = Number(formData.get('id'));
  const currentActive = formData.get('isActive') === 'true';

  if (!id) return;

  try {
    await db.orm.public.Product.where({ id }).update({
      isActive: !currentActive,
    });
  } catch (err) {
    console.error('Toggle product status error:', err);
  }

  revalidatePath('/admin');
  revalidatePath('/');
}

// 5. Ubah Mode Produk (Ready Stock vs Pre-Order)
export async function toggleProductPreOrder(
  productId: number,
  isPreOrder: boolean
): Promise<{ error?: string; success?: boolean }> {
  const admin = await requireAdmin();
  if (!admin) {
    return { error: 'Sesi admin tidak valid.' };
  }

  if (!productId) {
    return { error: 'ID produk tidak valid.' };
  }

  try {
    await db.orm.public.Product.where({ id: productId }).update({
      isPreOrder,
    });

    revalidatePath('/admin');
    revalidatePath('/');
    return { success: true };
  } catch (err) {
    console.error('Toggle pre-order error:', err);
    return { error: 'Gagal mengubah mode Ready Stock / Pre-Order.' };
  }
}

// 6. Update Harga & Stok Produk Langsung dari Daftar Produk
export async function updateProductPriceAndStock(
  productId: number,
  newPrice: number,
  newStock: number
): Promise<{ error?: string; success?: boolean }> {
  const admin = await requireAdmin();
  if (!admin) {
    return { error: 'Sesi admin tidak valid.' };
  }

  const safePrice = Math.floor(Number(newPrice) || 0);
  const safeStock = Math.max(0, Math.floor(Number(newStock) || 0));

  if (!productId || safePrice <= 0) {
    return { error: 'Harga produk harus lebih dari Rp 0.' };
  }

  try {
    await db.orm.public.Product.where({ id: productId }).update({
      price: safePrice,
      stock: safeStock,
    });

    revalidatePath('/admin');
    revalidatePath('/');
    return { success: true };
  } catch (err) {
    console.error('Update product error:', err);
    return { error: 'Gagal memperbarui harga dan stok produk.' };
  }
}

// 7. Hapus Produk Permanen
export async function deleteProduct(formData: FormData) {
  const admin = await requireAdmin();
  if (!admin) return;

  const id = Number(formData.get('id'));
  if (!id) return;

  try {
    const relatedItems = await db.orm.public.OrderItem.where({
      productId: id,
    }).all();

    for (const item of relatedItems) {
      await db.orm.public.OrderItem.where({ id: item.id }).delete();
    }

    await db.orm.public.Product.where({ id }).delete();
  } catch (err) {
    console.error('Delete product error:', err);
  }

  revalidatePath('/admin');
  revalidatePath('/');
  revalidatePath('/pesanan');
}

// 8. Retur Pesanan & Kembalikan Stok Produk
export async function markOrderAsRetur(
  orderId: number
): Promise<{ error?: string; success?: boolean }> {
  const admin = await requireAdmin();
  if (!admin) {
    return { error: 'Sesi admin tidak valid.' };
  }

  if (!orderId) {
    return { error: 'ID pesanan tidak valid.' };
  }

  try {
    const order = await db.orm.public.Order.where({ id: orderId }).first();
    if (!order || order.status === 'RETUR') {
      return { error: 'Pesanan tidak ditemukan atau sudah diretur.' };
    }

    const orderItems = await db.orm.public.OrderItem.where({ orderId }).all();

    await db.orm.public.Order.where({ id: orderId }).update({
      status: 'RETUR',
    });

    for (const item of orderItems) {
      const prod = await db.orm.public.Product.where({
        id: item.productId,
      }).first();
      if (prod) {
        await db.orm.public.Product.where({ id: prod.id }).update({
          stock: prod.stock + item.quantity,
        });
      }
    }

    revalidatePath('/admin');
    revalidatePath('/');
    revalidatePath('/pesanan');
    return { success: true };
  } catch (err) {
    console.error('Retur order error:', err);
    return { error: 'Gagal memproses retur pesanan.' };
  }
}

// 9. Konfirmasi Dana Masuk (PENDING -> LUNAS)
export async function confirmOrderPaid(
  orderId: number
): Promise<{ error?: string; success?: boolean }> {
  const admin = await requireAdmin();
  if (!admin) {
    return { error: 'Sesi admin tidak valid.' };
  }

  if (!orderId) {
    return { error: 'ID pesanan tidak valid.' };
  }

  try {
    const order = await db.orm.public.Order.where({ id: orderId }).first();
    if (!order || order.status !== 'PENDING') {
      return { error: 'Pesanan tidak ditemukan atau sudah diproses.' };
    }

    await db.orm.public.Order.where({ id: orderId }).update({
      status: 'LUNAS',
    });

    revalidatePath('/admin');
    revalidatePath('/pesanan');
    return { success: true };
  } catch (err) {
    console.error('Confirm order paid error:', err);
    return { error: 'Gagal mengonfirmasi pembayaran.' };
  }
}

// 10. Batalkan Pesanan Belum Dibayar & Kembalikan Stok
export async function cancelPendingOrder(
  orderId: number
): Promise<{ error?: string; success?: boolean }> {
  const admin = await requireAdmin();
  if (!admin) {
    return { error: 'Sesi admin tidak valid.' };
  }

  if (!orderId) {
    return { error: 'ID pesanan tidak valid.' };
  }

  try {
    const order = await db.orm.public.Order.where({ id: orderId }).first();
    if (!order || order.status !== 'PENDING') {
      return { error: 'Pesanan tidak ditemukan atau sudah diproses.' };
    }

    const orderItems = await db.orm.public.OrderItem.where({ orderId }).all();

    for (const item of orderItems) {
      const prod = await db.orm.public.Product.where({
        id: item.productId,
      }).first();
      if (prod) {
        await db.orm.public.Product.where({ id: prod.id }).update({
          stock: prod.stock + item.quantity,
        });
      }
    }

    await db.orm.public.Order.where({ id: orderId }).update({
      status: 'BATAL',
    });

    revalidatePath('/admin');
    revalidatePath('/');
    revalidatePath('/pesanan');
    return { success: true };
  } catch (err) {
    console.error('Cancel pending order error:', err);
    return { error: 'Gagal membatalkan pesanan.' };
  }
}