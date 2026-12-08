import jsQR from 'jsqr';
import QRCode from 'qrcode';

function parseEmvTlv(payload: string): { tag: string; value: string }[] {
  const items: { tag: string; value: string }[] = [];
  let i = 0;
  while (i + 4 <= payload.length) {
    const tag = payload.slice(i, i + 2);
    const len = parseInt(payload.slice(i + 2, i + 4), 10);
    if (Number.isNaN(len) || len < 0 || i + 4 + len > payload.length) {
      break;
    }
    const value = payload.slice(i + 4, i + 4 + len);
    items.push({ tag, value });
    i += 4 + len;
  }
  return items;
}

function crc16CcittFalse(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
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

export function buildDynamicQrisPayload(
  staticPayload: string,
  amount: number
): string {
  const cleanStatic = staticPayload.trim();
  const tlvList = parseEmvTlv(cleanStatic);

  if (tlvList.length === 0) {
    throw new Error('Format payload QRIS tidak valid.');
  }

  const safeAmount = Math.max(1, Math.round(amount));
  const amountTag = { tag: '54', value: String(safeAmount) };

  const rebuilt: { tag: string; value: string }[] = [];
  let hasPointOfInitiation = false;
  let amountInserted = false;

  for (const item of tlvList) {
    if (item.tag === '63') continue; // Hapus CRC lama
    if (item.tag === '54') continue; // Hapus nominal lama jika ada

    if (item.tag === '01') {
      hasPointOfInitiation = true;
      rebuilt.push({ tag: '01', value: '12' }); // Ubah Statis (11) -> Dinamis (12)
      continue;
    }

    if (item.tag === '58' && !amountInserted) {
      rebuilt.push(amountTag);
      amountInserted = true;
    }

    rebuilt.push(item);

    if (item.tag === '53' && !amountInserted) {
      rebuilt.push(amountTag);
      amountInserted = true;
    }
  }

  if (!hasPointOfInitiation) {
    rebuilt.splice(1, 0, { tag: '01', value: '12' });
  }

  if (!amountInserted) {
    rebuilt.push(amountTag);
  }

  const bodyWithoutCrc = rebuilt
    .map((item) => {
      const len = String(item.value.length).padStart(2, '0');
      return `${item.tag}${len}${item.value}`;
    })
    .join('');

  const payloadForCrc = `${bodyWithoutCrc}6304`;
  const newCrc = crc16CcittFalse(payloadForCrc);

  return `${payloadForCrc}${newCrc}`;
}

export async function decodeStaticQrisFromImage(
  imageSrc: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;

      const tryDecodeRegion = (
        sx: number,
        sy: number,
        sw: number,
        sh: number,
        scale = 1
      ): string | null => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(sw * scale);
        canvas.height = Math.round(sh * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'dontInvert',
        });
        return code?.data || null;
      };

      const fullResult = tryDecodeRegion(0, 0, w, h, 1);
      if (fullResult && fullResult.startsWith('000201')) {
        resolve(fullResult);
        return;
      }

      const cropX = Math.round(w * 0.15);
      const cropY = Math.round(h * 0.22);
      const cropW = Math.round(w * 0.7);
      const cropH = Math.round(h * 0.56);

      const centerResult =
        tryDecodeRegion(cropX, cropY, cropW, cropH, 1) ||
        tryDecodeRegion(cropX, cropY, cropW, cropH, 1.5);

      if (centerResult && centerResult.startsWith('000201')) {
        resolve(centerResult);
        return;
      }

      reject(new Error('Gagal membaca kode QRIS dari gambar.'));
    };

    img.onerror = () => {
      reject(new Error('Gagal memuat gambar QRIS.'));
    };

    img.src = imageSrc;
  });
}

export async function generateDynamicQrisDataUrl(
  baseImageSrc: string,
  amount: number
): Promise<string> {
  const envStatic = process.env.NEXT_PUBLIC_QRIS_STATIC?.trim();
  const staticPayload =
    envStatic && envStatic.startsWith('000201')
      ? envStatic
      : await decodeStaticQrisFromImage(baseImageSrc);

  const dynamicPayload = buildDynamicQrisPayload(staticPayload, amount);

  return QRCode.toDataURL(dynamicPayload, {
    width: 340,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#071E3D',
      light: '#FFFFFF',
    },
  });
}