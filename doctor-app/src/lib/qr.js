import qrcode from 'qrcode-generator';

// Mirrors secretary-app/src/lib/qr.js -- same library (and same
// cellSize/margin) as vendor/qrcode.js's renderQrInto(), just via the npm
// package instead of a vendored script tag.
export function renderQrDataUrl(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createDataURL(6, 4);
}
