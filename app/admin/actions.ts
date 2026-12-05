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

// 5. Update Harga & Stok Produk Langsung dari Daftar Produk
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

// 6. Hapus Produk (otomatis nonaktifkan jika sudah ada di riwayat pesanan)
export async function deleteProduct(formData: FormData) {
  const admin = await requireAdmin();
  if (!admin) return;

  const id = Number(formData.get('id'));
  if (!id) return;

  try {
    const usedInOrder = await db.orm.public.OrderItem.where({
      productId: id,
    }).first();

    if (usedInOrder) {
      await db.orm.public.Product.where({ id }).update({
        isActive: false,
      });
    } else {
      await db.orm.public.Product.where({ id }).delete();
    }
  } catch (err) {
    console.error('Delete product error:', err);
    try {
      await db.orm.public.Product.where({ id }).update({
        isActive: false,
      });
    } catch (fallbackErr) {
      console.error('Fallback hide product error:', fallbackErr);
    }
  }

  revalidatePath('/admin');
  revalidatePath('/');
}

// 7. Ubah Status Pesanan Mahasiswa (PENDING / LUNAS / SELESAI / BATAL)
export async function updateOrderStatus(formData: FormData) {
  const admin = await requireAdmin();
  if (!admin) return;

  const id = Number(formData.get('id'));
  const status = String(formData.get('status') || 'PENDING');
  const allowedStatuses = ['PENDING', 'LUNAS', 'SELESAI', 'BATAL'];

  if (!id || !allowedStatuses.includes(status)) return;

  try {
    await db.orm.public.Order.where({ id }).update({
      status,
    });
  } catch (err) {
    console.error('Update order status error:', err);
  }

  revalidatePath('/admin');
  revalidatePath('/pesanan');
}