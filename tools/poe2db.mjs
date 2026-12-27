// 讀取 poe2db 各裝備頁內嵌的詞綴資料，整理成「一條詞綴、多個階級」的形式。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const cache = new URL('.cache/mods/', import.meta.url);
const page = id => {
  const armour = id.match(/^(body-armour|helmet|gloves|boots)-(.+)$/);
  const name = { staff: 'Staves', quarterstaff: 'Quarterstaves', focus: 'Foci', 'body-armour': 'Body_Armours', gloves: 'Gloves', boots: 'Boots' };
  const plural = s => name[s] ?? s.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join('_') + 's';
  return armour ? `${plural(armour[1])}_${armour[2].replaceAll('-', '_')}` : plural(id);
};

async function raw(lang, name, fetchAgain) {
  const file = new URL(`${lang}-${name}.html`, cache);
  if (fetchAgain || !existsSync(file)) {
    const res = await fetch(`https://poe2db.tw/${lang}/${name}`, { headers: { 'User-Agent': 'kaji-data-builder/1.0' } });
    if (!res.ok) throw new Error(`poe2db ${lang}/${name} 回應 ${res.status}`);
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, await res.text());
    await new Promise(r => setTimeout(r, 500));
  }
  const html = readFileSync(file, 'utf8');
  const at = html.indexOf('"normal":[{');
  if (at < 0) throw new Error(`${lang}/${name} 沒有詞綴資料，網頁格式可能改了`);
  const start = html.lastIndexOf('({', at) + 1;
  return JSON.parse(html.slice(start, jsonEnd(html, start)));
}
function jsonEnd(s, i) {
  let depth = 0, quoted = false;
  for (; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && !--depth) return i + 1;
  }
  throw new Error('JSON 沒有結尾');
}

const plain = s => s.replace(/\[(?:[^\]|]*\|)([^\]]*)\]/g, '$1').replace(/<br\s*\/?>/g, ' / ').replace(/<[^>]+>/g, '').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const NUM = /\((-?[\d.]+)\s*—\s*(-?[\d.]+)\)|\d+(?:\.\d+)?/g;
const values = s => [...s.matchAll(NUM)].map(m => (m[1] ? `${m[1]}–${m[2]}` : m[0]));
const shape = s => s.replace(NUM, '#');

/** 裝備頁列出的基底：[{ en, zh, l, im }]。同名只留第一個，不含未使用的。 */
export async function basesOf(poolId, fetchAgain = false) {
  const read = async lang => {
    await raw(lang, page(poolId), fetchAgain);
    const html = readFileSync(new URL(`${lang}-${page(poolId)}.html`, cache), 'utf8');
    return html.split('<div class="col">').slice(1).flatMap(c => {
      const m = c.match(/<a class="whiteitem[^"]*"[^>]*href="([^"]+)">([^<]+)<\/a>([\s\S]*)/);
      if (!m || /DNT|Stack Size|堆疊/.test(m[2] + plain(m[3]).slice(0, 80))) return [];
      const im = [...m[3].matchAll(/<div class="implicitMod">([\s\S]*?)<\/div>/g)].map(x => plain(x[1])).filter(x => !/hidden/.test(x));
      return [{ href: m[1], name: plain(m[2]), l: Number(plain(m[3]).match(/Requires: Level (\d+)/)?.[1] ?? 1), im }];
    });
  };
  const tw = new Map((await read('tw')).map(b => [b.href, b.name])), seen = new Set();
  return (await read('us')).filter(b => tw.has(b.href) && !seen.has(b.name) && seen.add(b.name))
    .map(b => ({ en: b.name, zh: tw.get(b.href), l: b.l, ...(b.im.length ? { im: b.im.join(' / ') } : {}) }));
}

/** 回傳 [{ kind, t, family, level, weight, en, zh, item, tags, title }]，一列是一個階級。 */
export async function entries(poolId, fetchAgain = false) {
  const name = page(poolId);
  const [us, tw] = [await raw('us', name, fetchAgain), await raw('tw', name, fetchAgain)];
  return Object.keys(us).filter(k => Array.isArray(us[k]) && us[k].length && us[k][0].str).flatMap(kind => us[kind].map((e, i) => {
    const z = tw[kind][i];
    return {
      kind, t: { 1: 'p', 2: 's' }[e.ModGenerationTypeID] ?? 'x', family: (e.ModFamilyList ?? []).join('+'), level: Number(e.Level), weight: Number(e.DropChance),
      en: plain(e.str), zh: plain(z.str), item: plain(z.Name ?? ''), itemEn: plain(e.Name ?? ''), spawn: e.spawn_no ?? [], alloy: !!e.IsAlloy,
      tags: (e.mod_no ?? []).map(plain), title: plain((tw.config?.[kind]?.title ?? '').replace(/<span[^>]*data-bs-toggle[^>]*>/, '')),
    };
  }));
}
export { shape, values };
