import { db } from '../prisma/db';

function detectJurusanFTI(kelas?: string | null, npm?: string | null): string {
  const k = (kelas || '').toUpperCase();
  if (k.includes('IA')) return 'Informatika';
  if (k.includes('IB')) return 'Teknik Industri';
  if (k.includes('IC')) return 'Teknik Mesin';
  if (k.includes('ID')) return 'Teknik Elektro';
  if (k.includes('IE')) return 'Agroteknologi';

  const firstDigit = (npm || '').replace(/\D/g, '').charAt(0);
  if (firstDigit === '5') return 'Informatika';
  if (firstDigit === '1') return 'Teknik Industri';
  if (firstDigit === '2') return 'Teknik Mesin';
  if (firstDigit === '3') return 'Teknik Elektro';
  if (firstDigit === '4') return 'Agroteknologi';

  return 'Fakultas Teknologi Industri (FTI)';
}

function formatRupiah(angka: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(angka);
}

export async function notifyAdminOrderPaid(orderId: number): Promise<void> {
  try {
    const order = await db.orm.public.Order.where({ id: orderId }).first();
    if (!order) return;

    const [orderItems, allProducts] = await Promise.all([
      db.orm.public.OrderItem.where({ orderId: order.id }).all(),
      db.orm.public.Product.all(),
    ]);

    const productMap = new Map(allProducts.map((p) => [p.id, p.name]));

    const itemsText =
      orderItems.length > 0
        ? orderItems
            .map((item) => {
              const prodName =
                productMap.get(item.productId) || 'Merchandise FTI';
              const sizeLabel = item.size ? ` (${item.size})` : '';
              return `  - ${prodName}${sizeLabel} x${item.quantity} — ${formatRupiah(
                item.price * item.quantity
              )}`;
            })
            .join('\n')
        : '  - Detail item tidak tercatat';

    const jurusan = detectJurusanFTI(order.kelas, order.npm);
    const region = order.deliveryMethod || '-';

    const message = [
      '*PESANAN LUNAS — FTI LEGACY*',
      '',
      `• *Kode Order:* #${order.orderCode}`,
      `• *Nama:* ${order.customerName}`,
      `• *NPM:* ${order.npm || '-'}`,
      `• *Jurusan:* ${jurusan}`,
      `• *Kelas:* ${order.kelas || '-'}`,
      `• *Region:* ${region}`,
      `• *Barang:*`,
      itemsText,
      `• *Total Harga:* ${formatRupiah(order.totalAmount)}`,
      `• *Status:* LUNAS ✅`,
    ].join('\n');

    // 1. Kirim ke WhatsApp via Fonnte API
    const fonnteToken = process.env.FONNTE_TOKEN;
    const adminWaNumber = process.env.ADMIN_WA_NUMBER || '081517980878';

    if (fonnteToken && adminWaNumber) {
      await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: fonnteToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          target: adminWaNumber,
          message,
          countryCode: '62',
        }),
      });
    }

    // 2. Kirim ke Telegram Bot (opsional jika token diisi)
    const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
    const telegramChatId = process.env.TELEGRAM_CHAT_ID;

    if (telegramToken && telegramChatId) {
      const telegramText = message.replace(/\*/g, '');
      await fetch(
        `https://api.telegram.org/bot${telegramToken}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: telegramChatId,
            text: telegramText,
          }),
        }
      );
    }
  } catch (err) {
    console.error('Notify admin bot error:', err);
  }
}