// Генерация иконок приложения без внешних библиотек: node tools/make-icons.mjs
// Рисует силуэт корабля на тёмно-синем фоне → icons/*.png и icons/icon.svg.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BG = [0x1d, 0x35, 0x57];
const FG = [0xff, 0xff, 0xff];
const WAVE = [0x8e, 0xca, 0xe6];

// Фигуры в координатах 0..1
const SHAPES = [
  { color: FG, poly: [[0.14, 0.56], [0.86, 0.56], [0.76, 0.72], [0.24, 0.72]] }, // корпус
  { color: FG, rect: [0.36, 0.45, 0.64, 0.56] }, // надстройка
  { color: FG, rect: [0.43, 0.37, 0.57, 0.45] }, // рубка
  { color: FG, rect: [0.49, 0.22, 0.51, 0.37] }, // мачта
  { color: WAVE, rect: [0.2, 0.78, 0.8, 0.805] }, // волна
];

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inRoundRect(x, y, r) {
  if (r <= 0) return true;
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function colorAt(x, y, { radius, scale }) {
  if (!inRoundRect(x, y, radius)) return null;
  const sx = (x - 0.5) / scale + 0.5;
  const sy = (y - 0.5) / scale + 0.5;
  for (let i = SHAPES.length - 1; i >= 0; i--) {
    const s = SHAPES[i];
    const hit = s.poly ? inPoly(sx, sy, s.poly) : sx >= s.rect[0] && sx <= s.rect[2] && sy >= s.rect[1] && sy <= s.rect[3];
    if (hit) return s.color;
  }
  return BG;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, opts) {
  const SS = 4; // сглаживание: 4×4 выборки на пиксель
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = colorAt((x + (sx + 0.5) / SS) / size, (y + (sy + 0.5) / SS) / size, opts);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
        }
      }
      const n = SS * SS;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const cov = a / 255 || 1;
      raw[o] = Math.round(r / cov); raw[o + 1] = Math.round(g / cov); raw[o + 2] = Math.round(b / cov); raw[o + 3] = Math.round(a / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 бит, RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function svg() {
  const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  const parts = SHAPES.map((s) =>
    s.poly
      ? `<polygon fill="${hex(s.color)}" points="${s.poly.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')}"/>`
      : `<rect fill="${hex(s.color)}" x="${s.rect[0] * 100}" y="${s.rect[1] * 100}" width="${((s.rect[2] - s.rect[0]) * 100).toFixed(1)}" height="${((s.rect[3] - s.rect[1]) * 100).toFixed(1)}"/>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="18" fill="${hex(BG)}"/>${parts.join('')}</svg>\n`;
}

const dir = new URL('../icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
const out = {
  'icon-192.png': png(192, { radius: 0.18, scale: 1 }),
  'icon-512.png': png(512, { radius: 0.18, scale: 1 }),
  'maskable-512.png': png(512, { radius: 0, scale: 0.8 }), // Android обрезает края — фигуры в безопасной зоне
  'apple-touch-icon.png': png(180, { radius: 0, scale: 0.9 }), // iOS сам скругляет углы
};
for (const [name, buf] of Object.entries(out)) writeFileSync(new URL(name, dir), buf);
writeFileSync(new URL('icon.svg', dir), svg());
console.log('Иконки:', [...Object.keys(out), 'icon.svg'].join(', '));
