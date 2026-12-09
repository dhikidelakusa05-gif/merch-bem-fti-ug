import { db } from '../../prisma/db';
import AdminWorkspace, {
  AdminOrderRecord,
  AdminProductItem,
} from './AdminWorkspace';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const [admin, rawProducts, rawOrders, rawOrderItems] = await Promise.all([
    db.orm.public.Admin.first(),
    db.orm.public.Product.all(),
    db.orm.public.Order.all(),
    db.orm.public.OrderItem.all(),
  ]);

  const adminName = admin?.name ?? 'Admin BEM FTI UG';

  const todayFormatted = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());

  const products: AdminProductItem[] = rawProducts
    .sort((a, b) => a.id - b.id)
    .map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description ?? '',
      price: p.price,
      stock: p.stock,
      category: p.category,
      imageUrl: p.imageUrl ?? '',
      isPreOrder: p.isPreOrder,
      isActive: p.isActive,
    }));

  const productNameMap = new Map(rawProducts.map((p) => [p.id, p.name]));

  const orders: AdminOrderRecord[] = rawOrders
    .filter(
      (o) =>
        o.status === 'PENDING' || o.status === 'LUNAS' || o.status === 'RETUR'
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((o) => {
      const wibParts = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'Asia/Jakarta',
      }).format(o.createdAt); // YYYY-MM-DD

      const dateLabel = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
      }).format(o.createdAt);

      const items = rawOrderItems
        .filter((item) => item.orderId === o.id)
        .map((item) => ({
          id: item.id,
          productId: item.productId,
          productName: productNameMap.get(item.productId) ?? 'Merchandise FTI',
          size: item.size ?? 'Standar',
          quantity: item.quantity,
          price: item.price,
        }));

      return {
        id: o.id,
        orderCode: o.orderCode,
        customerName: o.customerName,
        npm: o.npm ?? '-',
        kelas: o.kelas ?? '-',
        whatsapp: o.whatsapp,
        deliveryMethod: o.deliveryMethod,
        notes: o.notes,
        totalAmount: o.totalAmount,
        status: o.status,
        paymentProof: o.paymentProof,
        dateKey: wibParts,
        dateLabel,
        items,
      };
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