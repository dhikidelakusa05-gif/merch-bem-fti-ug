import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from '../../prisma/db';
import { verifySession } from '../../lib/session';
import AdminWorkspace, {
  AdminOrderRecord,
  AdminProductItem,
} from './AdminWorkspace';

function parseOrderDate(orderCode: string) {
  // Format kode: ORD-YYYYMMDD-XXXXX atau POS-YYYYMMDD-XXXXX
  const match = orderCode.match(/^[A-Z]+-(\d{4})(\d{2})(\d{2})-/);
  if (match) {
    const [, yyyy, mm, dd] = match;
    const dateKey = `${yyyy}-${mm}-${dd}`;
    const d = new Date(`${dateKey}T00:00:00`);
    const dateLabel = Number.isNaN(d.getTime())
      ? dateKey
      : d.toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
    return { dateKey, dateLabel };
  }

  const fallback = new Date();
  return {
    dateKey: fallback.toISOString().slice(0, 10),
    dateLabel: fallback.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
  };
}

async function AdminDashboardContent() {
  const cookieStore = await cookies();
  const adminSession = verifySession<{
    id: number;
    username: string;
    name: string;
  }>(cookieStore.get('admin_session')?.value);

  if (!adminSession) {
    redirect('/admin/login');
  }

  const adminName = adminSession.name || 'Admin BEM FTI UG';

  const [rawProducts, rawOrders, rawOrderItems] = await Promise.all([
    db.orm.public.Product.all(),
    db.orm.public.Order.all(),
    db.orm.public.OrderItem.all(),
  ]);

  const products: AdminProductItem[] = [...rawProducts]
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map((p) => ({
      id: Number(p.id),
      name: String(p.name ?? ''),
      slug: String(p.slug ?? ''),
      description: String(p.description ?? ''),
      price: Number(p.price ?? 0),
      stock: Number(p.stock ?? 0),
      category: String(p.category || 'Apparel'),
      imageUrl: String(p.imageUrl || '/images/placeholder.jpg'),
      isPreOrder: Boolean(p.isPreOrder),
      isActive: Boolean(p.isActive),
    }));

  const productNameMap = new Map(products.map((p) => [p.id, p.name]));

  const orders: AdminOrderRecord[] = [...rawOrders]
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map((order) => {
      const code = String(order.orderCode ?? '');
      const { dateKey, dateLabel } = parseOrderDate(code);
      const rawProof = (order as Record<string, unknown>).paymentProof;

      return {
        id: Number(order.id),
        orderCode: code,
        customerName: String(order.customerName ?? '-'),
        npm: String(order.npm ?? '-'),
        kelas: String(order.kelas ?? '-'),
        whatsapp: String(order.whatsapp ?? '-'),
        deliveryMethod: String(order.deliveryMethod ?? 'Depok'),
        notes: order.notes ? String(order.notes) : null,
        totalAmount: Number(order.totalAmount ?? 0),
        status: String(order.status ?? 'PENDING'),
        paymentProof: rawProof ? String(rawProof) : null,
        dateKey,
        dateLabel,
        items: rawOrderItems
          .filter((item) => Number(item.orderId) === Number(order.id))
          .map((item) => ({
            id: Number(item.id),
            productId: Number(item.productId),
            productName:
              productNameMap.get(Number(item.productId)) ?? 'Produk Terhapus',
            size: String(item.size || 'Standar'),
            quantity: Number(item.quantity ?? 1),
            price: Number(item.price ?? 0),
          })),
      };
    });

  const todayFormatted = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <AdminWorkspace
      adminName={adminName}
      todayFormatted={todayFormatted}
      products={products}
      orders={orders}
    />
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm font-medium text-slate-500">
          Memuat Ruang Kerja Admin...
        </div>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}