// lib/notifyAdminBot.ts
import { db } from '../prisma/db';

function escapeHtml(text: unknown): string {
  return String(text ?? '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveRegion(dataOrder: Record<string, any>, rawCode: string): string {
  const rawRegion =
    dataOrder.region ||
    dataOrder.customerRegion ||
    dataOrder.campusRegion ||
    dataOrder.campus ||
    dataOrder.wilayah ||
    rawCode.match(/(DPK|KLM|CGK|KRC)/i)?.[1] ||
    '';

  if (!rawRegion) return '-';

  const map: Record<string, string> = {
    DPK: 'Region Depok (DPK)',
    KLM: 'Region Kalimalang (KLM)',
    CGK: 'Region Cengkareng (CGK)',
    KRC: 'Region Karawaci (KRC)',
  };
  return map[String(rawRegion).trim().toUpperCase()] || String(rawRegion);
}

function formatOrderItems(rawItems: unknown): string {
  let itemsList: any[] = [];

  if (Array.isArray(rawItems)) {
    itemsList = rawItems;
  } else if (typeof rawItems === 'string' && rawItems.trim().length > 0) {
    try {
      const parsed = JSON.parse(rawItems);
      if (Array.isArray(parsed)) itemsList = parsed;
      else return escapeHtml(rawItems);
    } catch {
      return escapeHtml(rawItems);
    }
  }

  if (itemsList.length === 0) return '-';

  return itemsList
    .map((item: any) => {
      const name =
        item.product?.name ||
        item.productName ||
        item.title ||
        item.name ||
        'Produk';
      const variant = item.size || item.ukuran || item.variant;
      const sizeText = variant ? ` (${variant})` : '';
      const qty = Number(item.quantity ?? item.qty ?? 1);
      const unitPrice = Number(item.price ?? item.product?.price ?? 0);
      const subtotal =
        unitPrice > 0 ? ` — Rp ${(unitPrice * qty).toLocaleString('id-ID')}` : '';
      return `• ${escapeHtml(name)}${escapeHtml(sizeText)} x${qty}${subtotal}`;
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

  const ormPublic = (db as any)?.orm?.public;
  let order: Record<string, any> | null = null;

  if (orderOrId && typeof orderOrId === 'object') {
    order = orderOrId;
  } else if (ormPublic?.Order) {
    const numericId = Number(String(orderOrId).replace(/^#/, '').trim());

    try {
      const allOrders = await ormPublic.Order.all();
      if (!Number.isNaN(numericId)) {
        order = allOrders.find((o: any) => Number(o.id) === numericId) || null;
      }
      if (!order) {
        const rawCode = String(orderOrId).replace(/^#/, '').trim();
        order = allOrders.find((o: any) => String(o.orderCode) === rawCode) || null;
      }

      if (order && !order.items && ormPublic.OrderItem) {
        const allOrderItems = await ormPublic.OrderItem.all();
        const matchedItems = allOrderItems.filter(
          (it: any) => Number(it.orderId) === Number(order!.id)
        );

        if (matchedItems.length > 0 && ormPublic.Product) {
          const allProducts = await ormPublic.Product.all();
          for (const it of matchedItems) {
            if (!it.product && it.productId != null) {
              it.product = allProducts.find(
                (p: any) => Number(p.id) === Number(it.productId) || p.id === it.productId
              );
            }
          }
        }

        order = { ...order, items: matchedItems };
      }
    } catch (err) {
      console.error('[Telegram Bot] Gagal query db.orm.public:', err);
    }
  }

  const dataOrder = order ?? { orderCode: `#${orderOrId}` };
  const rawCode = String(dataOrder.orderCode || dataOrder.id || '-');
  const displayCode = rawCode.startsWith('#') ? rawCode : `#${rawCode}`;

  const nama =
    dataOrder.customerName ||
    dataOrder.buyerName ||
    dataOrder.name ||
    '-';
  const npm = dataOrder.npm || dataOrder.customerNpm || '';
  const kelas = dataOrder.kelas || dataOrder.customerClass || dataOrder.className || '';
  const npmKelas = [npm, kelas ? `(${kelas})` : ''].filter(Boolean).join(' ');

  const noHp =
    dataOrder.customerPhone ||
    dataOrder.phone ||
    dataOrder.buyerPhone ||
    dataOrder.whatsapp ||
    '-';

  const regionText = resolveRegion(dataOrder, rawCode);
  const total = Number(dataOrder.totalAmount ?? dataOrder.total ?? 0).toLocaleString('id-ID');
  const itemsText = formatOrderItems(dataOrder.items);

  const message = [
    '✅ <b>PESANAN BARU LUNAS — MERCH BEM FTI UG</b>',
    '',
    `🧾 <b>Kode Order:</b> <code>${escapeHtml(displayCode)}</code>`,
    `👤 <b>Pembeli:</b> ${escapeHtml(nama)}`,
    `🎓 <b>NPM / Kelas:</b> ${escapeHtml(npmKelas || '-')}`,
    `📱 <b>No. WA:</b> <code>${escapeHtml(noHp)}</code>`,
    `📍 <b>Region:</b> ${escapeHtml(regionText)}`,
    `💳 <b>Metode:</b> ${escapeHtml(dataOrder.paymentMethod || dataOrder.paymentProof || 'QRIS')}`,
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