// lib/notifyAdminBot.ts
import { db } from '../prisma/db';

function escapeHtml(text: unknown): string {
  return String(text ?? '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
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
        item.productName || item.title || item.name || item.product?.name || 'Produk';
      const variant = item.size || item.ukuran || item.variant;
      const sizeText = variant ? ` (${variant})` : '';
      const qty = item.quantity ?? item.qty ?? 1;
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
    const orderModel =
      prismaAny.Order || prismaAny.order || prismaAny.Pesanan || prismaAny.pesanan;

    if (orderModel && typeof orderModel.findUnique === 'function') {
      try {
        const found = await orderModel.findUnique({
          where: { id: numericId },
        });
        order = (found as Record<string, any>) ?? { id: numericId };
      } catch {
        order = { id: numericId };
      }
    } else {
      order = { id: numericId };
    }

    const itemModel =
      prismaAny.OrderItem || prismaAny.orderItem || prismaAny.DetailPesanan;
    if (!order.items && !order.orderItems && itemModel && typeof itemModel.findMany === 'function') {
      try {
        order.items = await itemModel.findMany({
          where: { orderId: numericId },
        });
      } catch {
        // Abaikan jika struktur relasi berbeda
      }
    }
  } else if (typeof orderOrId === 'string') {
    order = { orderCode: orderOrId };
  } else if (orderOrId && typeof orderOrId === 'object') {
    order = orderOrId;
  }

  const orderId =
    order.orderCode ||
    order.orderNumber ||
    order.code ||
    order.midtransOrderId ||
    (order.id ? `#${order.id}` : '-');
  const nama =
    order.customerName ||
    order.buyerName ||
    order.name ||
    order.nama ||
    order.user?.name ||
    '-';
  const noHp =
    order.customerPhone ||
    order.buyerPhone ||
    order.whatsapp ||
    order.noWa ||
    order.noHp ||
    order.phone ||
    order.user?.phone ||
    '-';
  const wilayah =
    order.region || order.wilayah || order.campus || order.kampus || '-';
  const total = Number(
    order.totalAmount ??
      order.totalPrice ??
      order.grossAmount ??
      order.total ??
      order.amount ??
      0
  ).toLocaleString('id-ID');

  const itemsText = formatOrderItems(order.items ?? order.orderItems);

  const message = [
    '✅ <b>PESANAN BARU LUNAS — MERCH BEM FTI UG</b>',
    '',
    `🧾 <b>Kode Order:</b> <code>${escapeHtml(orderId)}</code>`,
    `👤 <b>Nama:</b> ${escapeHtml(nama)}`,
    `📱 <b>No. WA:</b> <code>${escapeHtml(noHp)}</code>`,
    `📍 <b>Wilayah:</b> ${escapeHtml(wilayah)}`,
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