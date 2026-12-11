import { db } from '../prisma/db';

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount);
}

export async function notifyAdminOrderPaid(orderId: number): Promise<void> {
  try {
    const order = await db.orm.public.Order.where({ id: orderId }).first();
    if (!order) return;

    const user = await db.orm.public.User.where({ npm: order.npm }).first();
    const jurusan = user?.jurusan || 'Informatika';

    const orderItems = await db.orm.public.OrderItem.where({
      orderId: order.id,
    }).all();

    const itemDetails: {
      name: string;
      size: string;
      quantity: number;
      price: number;
      subtotal: number;
    }[] = [];

    for (const item of orderItems) {
      const product = await db.orm.public.Product.where({
        id: item.productId,
      }).first();
      const productName = product?.name || `Produk #${item.productId}`;
      itemDetails.push({
        name: productName,
        size: item.size || 'Standar',
        quantity: item.quantity,
        price: item.price,
        subtotal: item.price * item.quantity,
      });
    }

    const itemsText =
      itemDetails.length > 0
        ? itemDetails
            .map(
              (item, idx) =>
                `${idx + 1}. ${item.name} (${item.size}) x${item.quantity} — ${formatRupiah(item.subtotal)}`
            )
            .join('\n')
        : '-';

    const message = [
      '*PEMBAYARAN LUNAS — MERCH BEM FTI UG*',
      '',
      `*No. Order:* ${order.orderCode}`,
      `*Nama:* ${order.customerName}`,
      `*NPM:* ${order.npm}`,
      `*Kelas:* ${order.kelas}`,
      `*Jurusan:* ${jurusan}`,
      `*Region:* ${order.deliveryMethod}`,
      `*WhatsApp Pembeli:* ${order.whatsapp}`,
      order.notes ? `*Catatan:* ${order.notes}` : null,
      '',
      '*Daftar Barang yang Diorder:*',
      itemsText,
      '',
      `*Total Pembayaran:* ${formatRupiah(order.totalAmount)}`,
      '*Status:* LUNAS (QRIS Midtrans)',
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    const adminPhone = (process.env.ADMIN_WA_NUMBER || '').replace(/\D/g, '');
    const customWebhookUrl = (process.env.WA_BOT_WEBHOOK_URL || '').trim();
    const customWebhookToken = (process.env.WA_BOT_TOKEN || '').trim();
    const fonnteToken = (
      process.env.FONNTE_TOKEN ||
      process.env.FONNTE ||
      ''
    ).trim();

    // Jalur 1: Bot WA Sendiri (Node.js / Baileys / Express Webhook)
    if (customWebhookUrl) {
      await fetch(customWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(customWebhookToken
            ? { Authorization: `Bearer ${customWebhookToken}` }
            : {}),
        },
        body: JSON.stringify({
          event: 'order.paid',
          target: adminPhone,
          message,
          order: {
            orderCode: order.orderCode,
            customerName: order.customerName,
            npm: order.npm,
            kelas: order.kelas,
            jurusan,
            region: order.deliveryMethod,
            whatsapp: order.whatsapp,
            notes: order.notes || '',
            items: itemDetails,
            totalAmount: order.totalAmount,
            status: 'LUNAS',
          },
        }),
      });
      return;
    }

    // Jalur 2: Gateway Fonnte
    if (fonnteToken && adminPhone) {
      await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: fonnteToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          target: adminPhone,
          message,
          countryCode: '62',
        }),
      });
    }
  } catch (err) {
    console.error('notifyAdminOrderPaid error:', err);
  }
}