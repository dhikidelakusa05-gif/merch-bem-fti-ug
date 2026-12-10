import fs from 'fs';
import path from 'path';
import jpeg from 'jpeg-js';
import jsQR from 'jsqr';
import QRCode from 'qrcode';

let cachedStaticQrisPayload: string | null = null;

function extractStaticQrisPayload(): string {
  if (cachedStaticQrisPayload) {
    return cachedStaticQrisPayload;
  }

  const imagePath = path.join(
    process.cwd(),
    'public',
    'images',
    'qris-fti-legacy.jpeg'
  );
  const fileBuffer = fs.readFileSync(imagePath);
  const rawImage = jpeg.decode(fileBuffer, { useTArray: true });

  const clampedData = new Uint8ClampedArray(
    rawImage.data.buffer,
    rawImage.data.byteOffset,
    rawImage.data.byteLength
  );

  const decoded = jsQR(clampedData, rawImage.width, rawImage.height);
  if (!decoded || !decoded.data || !decoded.data.startsWith('000201')) {
    throw new Error('Gagal membaca payload QRIS dari qris-fti-legacy.jpeg');
  }

  cachedStaticQrisPayload = decoded.data.trim();
  return cachedStaticQrisPayload;
}

function crc16ccitt(payloadWithoutCrc: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrc.length; i++) {
    crc ^= payloadWithoutCrc.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function injectLockedAmount(staticPayload: string, amount: number): string {
  const tags: { tag: string; value: string }[] = [];
  let pos = 0;

  while (pos + 4 <= staticPayload.length) {
    const tag = staticPayload.slice(pos, pos + 2);
    const len = parseInt(staticPayload.slice(pos + 2, pos + 4), 10);
    if (Number.isNaN(len) || pos + 4 + len > staticPayload.length) break;

    const value = staticPayload.slice(pos + 4, pos + 4 + len);
    pos += 4 + len;

    // Abaikan Tag 54 (nominal lama) dan Tag 63 (CRC lama)
    if (tag === '54' || tag === '63') continue;

    // Ubah Point of Initiation Method dari 11 (Statis) menjadi 12 (Dinamis)
    if (tag === '01') {
      tags.push({ tag: '01', value: '12' });
    } else {
      tags.push({ tag, value });
    }
  }

  const amountStr = String(Math.round(amount));
  const amountTag = { tag: '54', value: amountStr };

  // Sisipkan Tag 54 tepat sebelum Tag >= 58 (Country Code 'ID') sesuai urutan EMVCo
  const insertIdx = tags.findIndex((t) => parseInt(t.tag, 10) > 54);
  if (insertIdx === -1) {
    tags.push(amountTag);
  } else {
    tags.splice(insertIdx, 0, amountTag);
  }

  const body = tags
    .map(
      (t) => `${t.tag}${String(t.value.length).padStart(2, '0')}${t.value}`
    )
    .join('');

  const payloadWithCrcHeader = `${body}6304`;
  const checksum = crc16ccitt(payloadWithCrcHeader);

  return `${payloadWithCrcHeader}${checksum}`;
}

export async function generateLockedQrisDataUrl(
  amount: number
): Promise<string> {
  const basePayload = extractStaticQrisPayload();
  const dynamicPayload = injectLockedAmount(basePayload, amount);

  return QRCode.toDataURL(dynamicPayload, {
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}