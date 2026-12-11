// lib/notifyAdminBot.ts
import { db } from '../prisma/db';

function escapeHtml(text: unknown): string {
  return String(text ?? '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function findModel(prismaAny: any, candidates: string[]) {
  for (const name of candidates) {
    if (prismaAny?.[name] && typeof prismaAny[name].findUnique === 'function') {
      return prismaAny[name];
    }
  }
  return null;
}

function formatOrderItems(rawItems: unknown): string {
  let itemsList: any[] | null = null;

  if (Array.isArray(rawItems)) {
    itemsList = rawItems;
  } else if (typeof rawItems === 'string' && rawItems.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawItems);
      if (Array.isArray(parsed)) {
        itemsList = parsed;
      } else {
        return escapeHtml(rawItems);
      }
    } catch {
      return escapeHtml(rawItems);
    }
  }

  if (!itemsList || itemsList.length === 0) return '-';

  return itemsList
    .map((item: any) => {
      const itemName =
        item.productName ||
        item.product_name ||
        item.title ||
        item.name ||
        item.product?.name ||
        item.product?.title ||
        'Produk';
      const variant = item.size || item.ukuran || item.variant || item.varian;
      const sizeText = variant ? ` (${variant})` : '';
      const qty = item.quantity ?? item.qty ?? item.jumlah ?? 1;
      return `• ${escapeHtml(itemName)}${escapeHtml(sizeText)} x${qty}`;
    })
    .join('\n');
}

export async function notifyAdminOrderPaid(orderOrId: number | string | Record<string, any>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn('[Telegram Bot] TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum diset.');
    return { success: false, error: 'Missing Telegram env vars' };
  }

  let order: Record<string, any> = {};
  const prismaAny = db as any;

  if (typeof orderOrId === 'number' || (typeof orderOrId === 'string' && /^\d+$/.test(orderOrId))) {
    const numericId = Number(orderOrId);
    const orderModel = findModel(prismaAny, [
      'orders',
      'Order',
      'order',
      'transactions',
      'Transaction',
      'pesanan',
      'Pesanan',
    ]);

    if (orderModel) {
      try {
        const found = await orderModel.findUnique({ where: { id: numericId } });
        if (found) order = { ...found };
      } catch (err) {
        console.error('[Telegram Bot] Gagal query order:', err);
      }
    }

    if (!order.id) order.id = numericId;

    // Ambil data user jika ada userId / user_id
    const userId = order.userId ?? order.user_id;
    if (userId && !order.user) {
      const userModel = findModel(prismaAny, ['users', 'User', 'user']);
      if (userModel) {
        try {
          order.user = await userModel.findUnique({ where: { id: userId } });
        } catch {
          // Abaikan jika struktur berbeda
        }
      }
    }

    // Ambil daftar item pesanan jika belum ada di kolom order
    if (!order.items && !order.orderItems && !order.order_items) {
      const itemModel = findModel(prismaAny, [
        'orderItems',
        'order_items',
        'OrderItem',
        'orderItem',
        'items',
        'Item',
      ]);
      const productModel = findModel(prismaAny, ['products', 'Product', 'product']);

      if (itemModel && typeof itemModel.findMany === 'function') {
        let fetchedItems: any[] = [];
        try {
          fetchedItems = await itemModel.findMany({ where: { orderId: numericId } });
        } catch {
          try {
            fetchedItems = await itemModel.findMany({ where: { order_id: numericId } });
          } catch {
            // Abaikan
          }
        }

        if (fetchedItems.length > 0 && productModel) {
          for (const it of fetchedItems) {
            const prodId = it.productId ?? it.product_id;
            if (prodId && !it.product && !it.productName && !it.name) {
              try {
                it.product = await productModel.findUnique({ where: { id: prodId } });
              } catch {
                // Abaikan
              }
            }
          }
        }

        order.items = fetchedItems;
      }
    }
  } else if (typeof orderOrId === 'string') {
    order = { orderCode: orderOrId };
  } else if (orderOrId && typeof orderOrId === 'object') {
    order = orderOrId;
  }

  const orderCode =
    order.orderCode ||
    order.order_code ||
    order.invoiceNumber ||
    order.invoice_number ||
    order.orderNumber ||
    order.order_number ||
    order.code ||
    order.midtransOrderId ||
    order.midtrans_order_id ||
    (order.id ? `#${order.id}` : '-');

  const rawNama =
    order.customerName ||
    order.customer_name ||
    order.buyerName ||
    order.buyer_name ||
    order.fullName ||
    order.full_name ||
    order.name ||
    order.nama ||
    order.user?.name ||
    order.user?.fullName ||
    '-';

  const npm = order.npm || order.nim || order.user?.npm || '';
  const kelas = order.kelas || order.className || order.class_name || order.user?.kelas || '';
  const identitasTambahan = [npm, kelas ? `(${kelas})` : ''].filter(Boolean).join(' ');
  const namaLengkap = identitasTambahan ? `${rawNama} — ${identitasTambahan}` : rawNama;

  const noHp =
    order.customerPhone ||
    order.customer_phone ||
    order.buyerPhone ||
    order.buyer_phone ||
    order.whatsapp ||
    order.noWa ||
    order.no_wa ||
    order.noHp ||
    order.no_hp ||
    order.phone ||
    order.user?.phone ||
    order.user?.whatsapp ||
    '-';

  const wilayah =
    order.region ||
    order.wilayah ||
    order.campus ||
    order.kampus ||
    order.user?.region ||
    '-';

  const total = Number(
    order.totalAmount ??
      order.total_amount ??
      order.totalPrice ??
      order.total_price ??
      order.grossAmount ??
      order.gross_amount ??
      order.total ??
      order.amount ??
      0
  ).toLocaleString('id-ID');

  const itemsText = formatOrderItems(order.items ?? order.orderItems ?? order.order_items);

  const message = [
    '✅ <b>PESANAN BARU LUNAS — MERCH BEM FTI UG</b>',
    '',
    `🧾 <b>Kode Order:</b> <code>${escapeHtml(orderCode)}</code>`,
    `👤 <b>Pembeli:</b> ${escapeHtml(namaLengkap)}`,
    `📱 <b>No. WA:</b> <code>${escapeHtml(noHp)}</code>`,
    `📍 <b>Region:</b> ${escapeHtml(wilayah)}`,
    `💰 <b>Total Bayar:</b> Rp ${total}`,
    '',
    '📦 <b>Detail Item:</b>',
    itemsText,
  ].join('\n');

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });

    const data = await res.json();
    if (!res.ok || !data.ok) {
      console.error('[Telegram Bot] Gagal kirim:', data);
      return { success: false, error: data.description || 'Telegram API error' };
    }

    return { success: true, data };
  } catch (error) {
    console.error('[Telegram Bot] Network error:', error);
    return { success: false, error: String(error) };
  }
}

export const notifyAdminBot = notifyAdminOrderPaid;
export default notifyAdminOrderPaid;