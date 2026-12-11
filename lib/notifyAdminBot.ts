// lib/notifyAdminBot.ts

function escapeHtml(text: unknown): string {
  return String(text ?? '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function notifyAdminBot(order: Record<string, any>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn('[Telegram Bot] TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum diset.');
    return { success: false, error: 'Missing Telegram env vars' };
  }

  const orderId = order.orderCode || order.code || order.orderId || order.id || '-';
  const nama = order.customerName || order.nama || order.name || '-';
  const noHp = order.customerPhone || order.noHp || order.whatsapp || order.phone || '-';
  const wilayah = order.region || order.wilayah || order.campus || '-';
  const total = Number(order.totalAmount ?? order.total ?? 0).toLocaleString('id-ID');

  let itemsText = '-';
  if (Array.isArray(order.items) && order.items.length > 0) {
    itemsText = order.items
      .map((item: any) => {
        const itemName = item.productName || item.name || item.product?.name || 'Produk';
        const size = item.size || item.ukuran ? ` (${item.size || item.ukuran})` : '';
        const qty = item.quantity ?? item.qty ?? 1;
        return `• ${escapeHtml(itemName)}${escapeHtml(size)} x${qty}`;
      })
      .join('\n');
  } else if (typeof order.items === 'string') {
    itemsText = escapeHtml(order.items);
  }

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

export default notifyAdminBot;