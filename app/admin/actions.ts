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

export type PosCartItemInput = {
  productId: number;
  size: string;
  quantity: number;
};

export type PosReceiptData = {
  orderCode: string;
  dateStr: string;
  cashierName: string;
  customerName: string;
  paymentMethod: string;
  discountPercent: number;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  items: {
    name: string;
    size: string;
    quantity: number;
    price: number;
  }[];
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

  if (imageUrl.length > 1_500_000) {
    return { error: 'Ukuran gambar terlalu besar. Gunakan file yang lebih ringan.' };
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

  await db.orm.public.Product.where({ id }).update({
    isActive: !currentActive,
  });

  revalidatePath('/admin');
  revalidatePath('/');
}

// 5. Update Stok Cepat dari Tab Produk
export async function updateProductStock(productId: number, newStock: number) {
  const admin = await requireAdmin();
  if (!admin) return { error: 'Sesi admin tidak valid.' };

  const safeStock = Math.max(0, Math.floor(Number(newStock) || 0));
  await db.orm.public.Product.where({ id: productId }).update({
    stock: safeStock,
  });

  revalidatePath('/admin');
  revalidatePath('/');
  return { success: true };
}

// 6. Hapus Produk
export async function deleteProduct(formData: FormData) {
  const admin = await requireAdmin();
  if (!admin) return;

  const id = Number(formData.get('id'));
  if (!id) return;

  await db.orm.public.Product.where({ id }).delete();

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

  await db.orm.public.Order.where({ id }).update({
    status,
  });

  revalidatePath('/admin');
  revalidatePath('/pesanan');
}

// 8. Simpan Transaksi Kasir POS Langsung dari Tab Transaksi
export async function createPosTransaction(payload: {
  items: PosCartItemInput[];
  discountPercent: number;
  paymentMethod: string;
  customerName?: string;
}): Promise<{ error?: string; receipt?: PosReceiptData }> {
  const admin = await requireAdmin();
  if (!admin) {
    return { error: 'Sesi admin berakhir. Silakan login ulang.' };
  }

  if (!payload.items || payload.items.length === 0) {
    return { error: 'Keranjang transaksi masih kosong.' };
  }

  const discountPercent = Math.min(
    100,
    Math.max(0, Number(payload.discountPercent) || 0)
  );
  const paymentMethod = String(payload.paymentMethod || 'Tunai (Cash)').trim();
  const customerName =
    String(payload.customerName || '').trim() || 'Pembeli Langsung (POS)';

  const verifiedItems: {
    productId: number;
    name: string;
    size: string;
    quantity: number;
    price: number;
    isPreOrder: boolean;
    currentStock: number;
  }[] = [];

  for (const raw of payload.items) {
    const product = await db.orm.public.Product.where({
      id: Number(raw.productId),
    }).first();

    if (!product) {
      return { error: 'Salah satu produk tidak ditemukan di database.' };
    }

    const qty = Math.max(1, Math.floor(Number(raw.quantity) || 1));
    if (!product.isPreOrder && product.stock < qty) {
      return {
        error: `Stok "${product.name}" tidak cukup (sisa ${product.stock}).`,
      };
    }

    verifiedItems.push({
      productId: product.id,
      name: product.name,
      size: String(raw.size || 'Standar'),
      quantity: qty,
      price: product.price,
      isPreOrder: product.isPreOrder,
      currentStock: product.stock,
    });
  }

  const subtotal = verifiedItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
  const discountAmount = Math.round((subtotal * discountPercent) / 100);
  const totalAmount = Math.max(0, subtotal - discountAmount);

  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
  const orderCode = `POS-${ymd}-${rand}`;

  try {
    const createdOrder = await db.orm.public.Order.create({
      orderCode,
      customerName,
      npm: 'POS-KASIR',
      kelas: 'OFFLINE',
      whatsapp: '-',
      deliveryMethod: 'Stand Kasir',
      notes:
        discountPercent > 0
          ? `Diskon POS ${discountPercent}% (Kasir: ${admin.name})`
          : `Kasir: ${admin.name}`,
      totalAmount,
      status: 'LUNAS',
      paymentProof: paymentMethod,
    });

    const orderId =
      createdOrder?.id ??
      (await db.orm.public.Order.where({ orderCode }).first())?.id;

    if (!orderId) {
      return { error: 'Gagal mencatat transaksi ke database.' };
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

    revalidatePath('/admin');
    revalidatePath('/');

    const dateStr = now.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      receipt: {
        orderCode,
        dateStr,
        cashierName: admin.name,
        customerName,
        paymentMethod,
        discountPercent,
        subtotal,
        discountAmount,
        totalAmount,
        items: verifiedItems.map((i) => ({
          name: i.name,
          size: i.size,
          quantity: i.quantity,
          price: i.price,
        })),
      },
    };
  } catch (err) {
    console.error('POS transaction error:', err);
    return { error: 'Terjadi kesalahan saat menyimpan transaksi.' };
  }
}