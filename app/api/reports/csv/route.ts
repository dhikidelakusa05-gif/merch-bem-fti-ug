import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../prisma/db';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function getNowWIB() {
  const now = new Date();
  const wibString = now.toLocaleString('en-US', { timeZone: 'Asia/Jakarta' });
  return new Date(wibString);
}

function getMonthRangeWIB(year: number, monthIndex: number) {
  const monthStr = String(monthIndex + 1).padStart(2, '0');
  const start = new Date(`${year}-${monthStr}-01T00:00:00.000+07:00`);

  const nextYear = monthIndex === 11 ? year + 1 : year;
  const nextMonthStr = String(monthIndex === 11 ? 1 : monthIndex + 2).padStart(2, '0');
  const end = new Date(`${nextYear}-${nextMonthStr}-01T00:00:00.000+07:00`);

  return { start, end };
}

function escapeCsvCell(value: string | number) {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const year = Number(searchParams.get('year'));
  const month = Number(searchParams.get('month'));

  if (Number.isNaN(year) || Number.isNaN(month) || month < 0 || month > 11) {
    return NextResponse.json({ error: 'Parameter bulan/tahun tidak valid.' }, { status: 400 });
  }

  const nowWIB = getNowWIB();
  const currentYear = nowWIB.getFullYear();
  const currentMonth = nowWIB.getMonth();

  const isCompletedMonth =
    year < currentYear || (year === currentYear && month < currentMonth);

  if (!isCompletedMonth) {
    const unlockMonth = month === 11 ? 0 : month + 1;
    const unlockYear = month === 11 ? year + 1 : year;
    return NextResponse.json(
      {
        error: `Laporan bulan ${NAMA_BULAN[month]} ${year} masih berjalan. Unduhan CSV terbuka otomatis pada 1 ${NAMA_BULAN[unlockMonth]} ${unlockYear}.`,
      },
      { status: 403 }
    );
  }

  const { start, end } = getMonthRangeWIB(year, month);

  const [allOrders, allItems, allProducts] = await Promise.all([
    db.orm.public.Order.all(),
    db.orm.public.OrderItem.all(),
    db.orm.public.Product.all(),
  ]);

  const productMap = new Map(allProducts.map((p) => [p.id, p.name]));

  const orders = allOrders
    .filter(
      (o) =>
        (o.status === 'LUNAS' || o.status === 'RETUR') &&
        o.createdAt >= start &&
        o.createdAt < end
    )
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const headers = [
    'No',
    'Kode Pesanan',
    'Tanggal',
    'Nama Pembeli',
    'NPM',
    'Kelas',
    'Region',
    'Detail Produk',
    'Total Qty',
    'Status',
    'Nominal (Rp)',
  ];

  let totalLunasCount = 0;
  let totalReturCount = 0;
  let totalPendapatanBersih = 0;
  let totalNominalRetur = 0;

  const rows = orders.map((order, index) => {
    const tanggal = new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    }).format(order.createdAt);

    const items = allItems.filter((i) => i.orderId === order.id);
    const detailProduk = items
      .map((i) => {
        const prodName = productMap.get(i.productId) ?? 'Produk FTI';
        return `${prodName}${i.size ? ` (${i.size})` : ''} x${i.quantity}`;
      })
      .join(' | ');

    const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);

    if (order.status === 'LUNAS') {
      totalLunasCount += 1;
      totalPendapatanBersih += order.totalAmount;
    } else if (order.status === 'RETUR') {
      totalReturCount += 1;
      totalNominalRetur += order.totalAmount;
    }

    return [
      index + 1,
      order.orderCode,
      tanggal,
      order.customerName,
      order.npm ?? '-',
      order.kelas ?? '-',
      order.deliveryMethod,
      detailProduk,
      totalQty,
      order.status,
      order.status === 'RETUR' ? -order.totalAmount : order.totalAmount,
    ]
      .map(escapeCsvCell)
      .join(';');
  });

  const summaryRows = [
    '',
    ['RINGKASAN LAPORAN BULANAN', `${NAMA_BULAN[month]} ${year}`].join(';'),
    ['Total Pesanan Lunas', `${totalLunasCount} transaksi`].join(';'),
    ['Total Pesanan Retur', `${totalReturCount} transaksi`].join(';'),
    ['Potongan Nominal Retur (Rp)', totalNominalRetur].join(';'),
    ['Total Pendapatan Bersih Bulan Ini (Rp)', totalPendapatanBersih].join(';'),
  ];

  const csvContent = '\uFEFF' + [headers.join(';'), ...rows, ...summaryRows].join('\r\n');
  const fileName = `Laporan-Merch-BEM-FTI-${NAMA_BULAN[month]}-${year}.csv`;

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    },
  });
}