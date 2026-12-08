import { db } from '../../../prisma/db';
import MonthlyReportClient from '@/app/components/admin/MonthlyReportClient';
export const dynamic = 'force-dynamic';
export default async function AdminLaporanPage() {
  const nowWIB = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' })
  );

  const [allOrders, allItems, allProducts] = await Promise.all([
    db.orm.public.Order.all(),
    db.orm.public.OrderItem.all(),
    db.orm.public.Product.all(),
  ]);

  const productMap = new Map(allProducts.map((p) => [p.id, p.name]));

  const serializedOrders = allOrders
    .filter((order) => order.status === 'LUNAS' || order.status === 'RETUR')
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((order) => {
      const wibDate = new Date(
        order.createdAt.toLocaleString('en-US', { timeZone: 'Asia/Jakarta' })
      );
      const orderItems = allItems.filter((item) => item.orderId === order.id);

      return {
        id: order.id,
        orderCode: order.orderCode,
        customerName: order.customerName,
        npm: order.npm ?? '-',
        kelas: order.kelas ?? '-',
        whatsapp: order.whatsapp,
        deliveryMethod: order.deliveryMethod,
        status: order.status as 'LUNAS' | 'RETUR',
        totalAmount: order.totalAmount,
        createdAtISO: order.createdAt.toISOString(),
        year: wibDate.getFullYear(),
        month: wibDate.getMonth(),
        items: orderItems.map((item) => ({
          id: item.id,
          productName: productMap.get(item.productId) ?? 'Merchandise FTI',
          size: item.size,
          quantity: item.quantity,
          price: item.price,
        })),
      };
    });

  return (
    <MonthlyReportClient
      orders={serializedOrders}
      currentYear={nowWIB.getFullYear()}
      currentMonth={nowWIB.getMonth()}
    />
  );
}