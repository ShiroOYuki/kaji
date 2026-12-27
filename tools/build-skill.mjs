// 產生 skill/kaji-recipe 與 dist/kaji-recipe.skill。SKILL.md 和 validate.mjs 是手寫的，其餘由程式與資料產生，
// 這樣 skill 的驗證規則永遠和桌面程式相同。
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, crc32 } from 'node:zlib';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const dir = new URL('skill/kaji-recipe/', root);
const path = u => fileURLToPath(u);

await build({ entryPoints: [path(new URL('src/core/recipe.ts', root))], outfile: path(new URL('scripts/recipe.cjs', dir)), bundle: true, format: 'cjs', platform: 'node', target: 'node18', charset: 'utf8' });
const K = createRequire(import.meta.url)(path(new URL('scripts/recipe.cjs', dir)));
const pools = JSON.parse(readFileSync(new URL('data/mods.json', root), 'utf8'));
const recipes = JSON.parse(readFileSync(new URL('data/recipes.json', root), 'utf8')).recipes;

const refs = new URL('references/', dir);
rmSync(refs, { recursive: true, force: true });
mkdirSync(new URL('pools/', refs), { recursive: true });
writeFileSync(new URL('mods.json', refs), JSON.stringify(pools));
writeFileSync(new URL('pools.md', refs), '# 裝備類別\n\n' + pools.map(p => `- \`${p.id}\`：${p.zh}`).join('\n') + '\n');
writeFileSync(new URL('example.json', refs), JSON.stringify(K.wrap(recipes.filter(r => !r.id.startsWith('top-'))), null, 2) + '\n');
for (const p of pools) writeFileSync(new URL(`pools/${p.id}.md`, refs), `# ${p.zh}（${p.id}）

基底：${p.bases.map(b => b.en + (b.zh ? `（${b.zh}）` : '')).join('、')}

每行：id | 位置 | 中文 | 英文 | 最高階 | 權重。方括號開頭的行是大項標題，底下的詞綴只占一個名次。

${K.modList(p)}
`);

// 最小的 zip 寫入器，避免為了打包多一個相依套件
function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), body = deflateRawSync(data), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x5c21, 12);
    h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(offset, 42);
    parts.push(h, n, body); central.push(c, n);
    offset += 30 + n.length + body.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}
const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  .map(f => `${f.parentPath}/${f.name}`.replaceAll('\\', '/').replaceAll('//', '/')).sort()
  .map(f => ['kaji-recipe/' + f.slice(path(dir).replaceAll('\\', '/').length), readFileSync(f)]);
mkdirSync(new URL('dist/', root), { recursive: true });
writeFileSync(new URL('dist/kaji-recipe.skill', root), zip(files));
console.log(`dist/kaji-recipe.skill：${files.length} 個檔案`);
