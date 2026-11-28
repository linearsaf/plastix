import QRCode from 'qrcode';

export interface QrSvgData {
  size: number;
  path: string;
}

/**
 * Converts a QR payload string into a deterministic SVG path using `qrcode`'s matrix
 * so React renders crisp modules with Tailwind theme fills and zero `dangerouslySetInnerHTML`.
 */
export function qrToSvgPath(value: string): QrSvgData {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules;
  const segments: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (data[row * size + col]) {
        segments.push(`M${col} ${row}h1v1h-1z`);
      }
    }
  }
  return { size, path: segments.join('') };
}
