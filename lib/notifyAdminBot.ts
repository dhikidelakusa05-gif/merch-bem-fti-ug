// lib/notifyAdminBot.ts
import { db } from '../prisma/db';

function escapeHtml(text: unknown): string {
  return String(text ?? '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatRegion(region?: string): string {
  if (!region) return '-';
  const map: Record<string, string> = {
    DPK: 'Region Depok (DPK)',
    KLM: 'Region Kalimalang (KLM)',
    CGK: 'Region Cengkareng (CGK)',
    KRC: 'Region Karawaci (KRC)',
  };
  return map[region.toUpperCase()] || region;
}

function formatOrderItems(items: any[]): string {
  if (!Array.isArray(items) || items.length === 0) return '-';

  return items
    .map((item: any) => {
      const name = item.product?.name || item.productName || item.name || 'Produk';
      const size = item.size ? ` (${item.size})` : '';
      const qty = item.quantity ?? 1;
      const subtotal = item.price
        ? ` — Rp ${(Number(item.price) * Number(qty)).toLocaleString('id-ID')}`
        : '';
      return `• ${escapeHtml(name)}${escapeHtml(size)} x${qty}${subtotal}`;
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

  const prismaAny = db as any;
  const orderModel = prismaAny.Order || prismaAny.order;
  const itemModel = prismaAny.OrderItem || prismaAny.orderItem;
  const productModel = prismaAny.Product || prismaAny.product;

  let order: Record<string, any> | null = null;

  if (orderOrId && typeof orderOrId === 'object') {
    order = orderOrId;
  } else if (orderModel) {
    const rawStr = String(orderOrId).replace(/^#/, '').trim();
    const isNumericSuffix = /^\d+$/.test(rawStr);

    try {
      if (isNumericSuffix) {
        // Cari berdasarkan akhiran nomor urut pada orderCode (contoh: "-68")
        order = await orderModel.findFirst({
          where: { orderCode: { endsWith: `-${rawStr}` } },
          orderBy: { createdAt: 'desc' },
          include: { items: { include: { product: true } } },
        });
      } else {
        // Cari berdasarkan id (cuid) atau orderCode penuh
        order =
          (await orderModel.findUnique({
            where: { id: rawStr },
            include: { items: { include: { product: true } } },
          })) ||
          (await orderModel.findUnique({
            where: { orderCode: rawStr },
            include: { items: { include: { product: true } } },
          }));
      }
    } catch {
      // Fallback jika include relasi berbeda
      if (isNumericSuffix) {
        order = await orderModel.findFirst({
          where: { orderCode: { endsWith: `-${rawStr}` } },
          orderBy: { createdAt: 'desc' },
        });
      } else {
        order =
          (await orderModel.findUnique({ where: { id: rawStr } })) ||
          (await orderModel.findUnique({ where: { orderCode: rawStr } }));
      }
    }

    // Ambil items secara manual jika belum ikut ter-load
    if (order && !order.items && itemModel) {
      const fetchedItems = await itemModel.findMany({
        where: { orderId: order.id },
      });
      if (productModel) {
        for (const it of fetchedItems) {
          if (it.productId && !it.product) {
            it.product = await productModel.findUnique({
              where: { id: it.productId },
            });
          }
        }
      }
      order.items = fetchedItems;
    }
  }

  const dataOrder = order ?? { orderCode: `#${orderOrId}` };
  const rawCode = String(dataOrder.orderCode || dataOrder.id || '-');
  const displayCode = rawCode.startsWith('#') ? rawCode : `#${rawCode}`;
  const npmKelas = [dataOrder.npm, dataOrder.kelas ? `(${dataOrder.kelas})` : '']
    .filter(Boolean)
    .join(' ');
  const total = Number(dataOrder.totalAmount ?? 0).toLocaleString('id-ID');
  const itemsText = formatOrderItems(dataOrder.items || []);

  const message = [
    '✅ <b>PESANAN BARU LUNAS — MERCH BEM FTI UG</b>',
    '',
    `🧾 <b>Kode Order:</b> <code>${escapeHtml(displayCode)}</code>`,
    `👤 <b>Pembeli:</b> ${escapeHtml(dataOrder.buyerName || '-')}`,
    `🎓 <b>NPM / Kelas:</b> ${escapeHtml(npmKelas || '-')}`,
    `📱 <b>No. WA:</b> <code>${escapeHtml(dataOrder.phone || '-')}</code>`,
    `📍 <b>Region:</b> ${escapeHtml(formatRegion(dataOrder.region))}`,
    `💳 <b>Metode:</b> ${escapeHtml(dataOrder.paymentMethod || 'QRIS GoPay Merchant')}`,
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