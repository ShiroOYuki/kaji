// 把 build/icons/<名稱>.svg 轉成程式用的 icon.ico 和 icon.png。用法：npm run icon [-- hammer|anvil|bars]
// 24px 以下改用 <名稱>-small.svg，線條對齊像素，系統匣才看得清楚。用系統內建的 Edge 繪圖。
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const name = process.argv[2] ?? 'anvil';
const dir = new URL('../build/', import.meta.url);
const svg = file => 'data:image/svg+xml;base64,' + readFileSync(new URL(`icons/${file}.svg`, dir)).toString('base64');
const [large, small] = [svg(name), svg(name + '-small')];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
const draw = async size => Buffer.from(await page.evaluate(async ([src, n]) => {
  const img = new Image(), c = document.createElement('canvas');
  img.src = src; img.width = img.height = c.width = c.height = n;
  await img.decode();
  c.getContext('2d').drawImage(img, 0, 0, n, n);
  return c.toDataURL('image/png').split(',')[1];
}, [size <= 24 ? small : large, size]), 'base64');

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = [];
for (const n of sizes) images.push(await draw(n));
writeFileSync(new URL('icon.png', dir), await draw(512));
await browser.close();

// ICO：6 位元組檔頭，每張圖 16 位元組的目錄，後面接 PNG
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((n, i) => {
  const at = 6 + 16 * i;
  head[at] = head[at + 1] = n % 256;
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(images[i].length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += images[i].length;
});
writeFileSync(new URL('icon.ico', dir), Buffer.concat([head, ...images]));
console.log(`icon：${name}，${sizes.join('、')} px`);
