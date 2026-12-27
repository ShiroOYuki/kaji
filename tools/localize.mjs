// 由 data/mods.base.json 產生 data/mods.json：補上官方繁中的基底名稱與詞綴文字，再加入特殊來源的詞綴。
// 用法：node tools/localize.mjs          使用 tools/.cache 裡的來源檔
//       node tools/localize.mjs --fetch  重新下載來源（改版後使用）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { addSpecial } from './special.mjs';

const root = new URL('../', import.meta.url);
const cache = new URL('tools/.cache/', root);
const PAGES = ['Wands', 'Sceptres', 'Daggers', 'Claws', 'One_Hand_Swords', 'One_Hand_Axes', 'One_Hand_Maces', 'Spears', 'Flails', 'Staves', 'Quarterstaves', 'Bows', 'Crossbows', 'Two_Hand_Swords', 'Two_Hand_Axes', 'Two_Hand_Maces', 'Talismans', 'Body_Armours', 'Helmets', 'Gloves', 'Boots', 'Foci', 'Quivers', 'Bucklers', 'Tower_Shields', 'Targes', 'Crest_Shields', 'Amulets', 'Rings', 'Belts'];
const SOURCES = [
  ['en-stats.json', 'https://www.pathofexile.com/api/trade2/data/stats'],
  ['tw-stats.json', 'https://pathofexile.tw/api/trade2/data/stats'],
  ...PAGES.map(p => [`${p}.html`, `https://poe2db.tw/tw/${p}`]),
];

async function source(name, url) {
  const file = new URL(name, cache);
  if (process.argv.includes('--fetch') || !existsSync(file)) {
    const res = await fetch(url, { headers: { 'User-Agent': 'kaji-data-builder/1.0' } });
    if (!res.ok) throw new Error(`${url} 回應 ${res.status}`);
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, await res.text());
    await new Promise(r => setTimeout(r, 500));
  }
  return readFileSync(file, 'utf8');
}

const text = {};
for (const [name, url] of SOURCES) text[name] = await source(name, url);

// --- 基底：poe2db 的連結是英文名，連結文字是繁中名
const slug = s => decodeURIComponent(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const unescape = s => s.replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').trim();
const baseZh = new Map();
for (const p of PAGES) for (const [, href, label] of text[`${p}.html`].matchAll(/<a class="whiteitem[^"]*"[^>]*href="([^"]+)">([^<]+)<\/a>/g)) {
  const key = slug(href.split('/').pop());
  if (!baseZh.has(key)) baseZh.set(key, unescape(label));
}

// --- 詞綴：兩個語言的交易站 stat id 相同
const strip = s => s.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1');
const norm = s => strip(s).replace(/\s*\((?:Local|部分)\)$/, '').replace(/^\+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
const load = name => new Map(JSON.parse(text[name]).result.flatMap(g => g.entries.map(e => [e.id, e.text])));
const en = load('en-stats.json'), tw = load('tw-stats.json');
const statZh = new Map();
for (const [id, t] of en) {
  const zh = tw.get(id);
  if (zh && /[\u4e00-\u9fff]/.test(zh) && !statZh.has(norm(t))) statZh.set(norm(t), strip(zh).replace(/\s*[(（](?:Local|部分)[)）]$/, '').trim());
}
function official(part) {
  const direct = statZh.get(norm(part));
  // 英文有加號而中文漏掉時補上，避免顯示成「等級3」
  if (direct) return part.startsWith('+') && !direct.includes('+') ? direct.replace('#', '+#') : direct;
  // 交易站把「reduced」併在「increased」底下，中文對應增加／減少
  if (/\breduced\b/.test(part)) {
    const up = statZh.get(norm(part.replace(/\breduced\b/, 'increased')));
    if (up?.includes('增加')) return up.replace('增加', '減少');
  }
  return null;
}

const pools = JSON.parse(readFileSync(new URL('data/mods.base.json', root), 'utf8'));
const count = s => (s.match(/#/g) || []).length;
const report = { bases: 0, basesMissing: [], parts: 0, partsMissing: new Set(), changed: new Map() };
for (const p of pools) {
  for (const b of p.bases) {
    report.bases++;
    const zh = baseZh.get(slug(b.en));
    if (zh) b.zh = zh; else if (!b.zh) report.basesMissing.push(`${p.id}/${b.en}`);
  }
  for (const m of p.mods) {
    const enParts = m.en.split(' / '), zhParts = m.zh.split(' / ');
    if (enParts.length !== zhParts.length) { report.partsMissing.add(m.en); continue; }
    const off = enParts.map(official);
    report.parts += off.length;
    off.forEach((o, i) => o || report.partsMissing.add(enParts[i]));
    // 比對物品文字用：每一行的英文與官方中文
    m.tx = enParts.map((e, i) => off[i] ? [e, off[i]] : [e]);
    // 顯示用：數字個數一致才換成官方用字；兩個以上數字時中文語序可能不同，維持原譯
    const shown = zhParts.map((z, i) => off[i] && count(off[i]) === count(z) && (count(z) < 2 || m.nt) ? off[i] : z);
    const next = shown.join(' / ');
    if (next !== m.zh) { report.changed.set(m.zh, next); m.zh = next; }
    if (m.id === 'AdditionalAmmo') {
      // 來源把「an additional bolt」那階記成沒有數字，遊戲中文是「額外1發」
      m.zh = '裝填額外#發弩箭';
      for (const t of m.tiers) if (!t.v.length) t.v = ['1'];
      m.tx = [[m.en, m.zh, 'Loads an additional bolt']];
    }
    if (m.nt && shown.every((z, i) => z !== enParts[i])) delete m.nt;
  }
}
const special = await addSpecial(pools, process.argv.includes('--fetch'));
writeFileSync(new URL('data/mods.json', root), JSON.stringify(pools));

console.log(`基底 ${report.bases}，缺中文 ${report.basesMissing.length}`, report.basesMissing);
console.log(`詞綴行 ${report.parts}，對不到官方文字的有 ${report.partsMissing.size} 種`);
console.log(`仍是英文的詞綴 ${pools.flatMap(p => p.mods).filter(m => m.nt).length}，改用官方用字 ${report.changed.size} 種`);
console.log('特殊來源詞綴（不重複）：', Object.entries(special.added).map(([k, v]) => `${k} ${v.size}`).join('、'));
console.log('移除錯置的詞綴：', special.removed, '；用同部位交集推得：', special.derived);
console.log('交易站用字和遊戲不同，已改用編年史：', [...special.gameText]);
const unmatched = new Set(pools.flatMap(p => p.mods.filter(m => !m.nt && !m.tx?.every(t => /[\u4e00-\u9fff]/.test(t[1] ?? t[0]))).map(m => m.en)));
console.log('沒有中文可比對遊戲文字：', [...unmatched]);
console.log('補上漏掉的基底：', special.bases.join('、'));
console.log('補上漏掉的一般詞綴：', special.regular, '；數字順序改照中文：', [...special.reordered]);
console.log('沒有互斥資料：', [...special.noFamily]);
console.log('中英數字順序不同：', [...special.order]);
if (process.argv.includes('--verbose')) { console.log([...report.partsMissing].join('\n')); for (const [a, b] of report.changed) console.log(a, '→', b); }
