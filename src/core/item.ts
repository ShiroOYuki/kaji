// 解析遊戲內複製的物品文字。Ctrl+C 有基底與物等；Ctrl+Alt+C 另外標出每條詞綴是前綴還是後綴。
import type { ItemMod, ModDef, ParsedItem, Pool, Rarity, Side } from './types';

// 遊戲實際會寫「種類」也會寫「物品種類」
const CLASS_LINE = /^(?:(?:物品)?(?:種類|類別)|Item Class)\s*[:：]\s*(.+)$/i;
const RARITY_LINE = /^(?:稀有度|Rarity)\s*[:：]\s*(.+)$/i;
const ILVL = /(?:物品等級|Item Level)\s*[:：]\s*(\d+)/i;
const SEPARATOR = /^-{4,}$/;
const RARITIES: Record<string, Rarity> = {
  // 繁中版的普通裝備會寫成「中」
  普通: 'normal', 中: 'normal', 魔法: 'magic', 稀有: 'rare', 傳奇: 'unique',
  normal: 'normal', magic: 'magic', rare: 'rare', unique: 'unique',
};
// 物品種類 → 類別 id（防具再依防禦值補上屬性）。中文取自遊戲與編年史的用字。
const CLASSES: Record<string, string> = {
  頭部: 'helmet', 頭盔: 'helmet', helmets: 'helmet', 胸甲: 'body-armour', 身體護甲: 'body-armour', 'body armours': 'body-armour',
  手套: 'gloves', gloves: 'gloves', 鞋子: 'boots', boots: 'boots', 護身符: 'amulet', 項鍊: 'amulet', 戰杖: 'quarterstaff',
  staves: 'staff', quarterstaves: 'quarterstaff', foci: 'focus',
};

const looksLikeItem = (text: string) => {
  const first = text.trimStart().split(/\r?\n/, 1)[0]!.trim();
  // 開頭的寫法改了也不能毫無反應：有物品等級和分隔線就當成物品
  return CLASS_LINE.test(first) || RARITY_LINE.test(first) || (/^(?:物品等級|Item Level)\s*[:：]\s*\d+/im.test(text) && /^-{4,}\s*$/m.test(text));
};

function findPoolByClass(name: string, text: string, pools: Pool[]): Pool | undefined {
  const key = name.trim().toLowerCase();
  const id = CLASSES[key];
  const direct = pools.find(p => p.id === id || p.zh === name.trim() || p.en.toLowerCase() + 's' === key || p.en.toLowerCase() === key);
  if (direct || !id) return direct;
  const has = (re: RegExp) => re.test(text);
  const attrs = [
    has(/^(?:護甲|護甲值|Armour)\s*[:：]/m) && 'str',
    has(/^(?:閃避|閃避值|Evasion Rating)\s*[:：]/m) && 'dex',
    has(/^(?:能量護盾|Energy Shield)\s*[:：]/m) && 'int',
  ].filter(Boolean);
  return pools.find(p => p.id === [id, ...attrs].join('-'));
}

/** 名稱行由下往上找，稀有物品的基底在自訂名稱的下一行；同一行取最長的基底名。 */
function findBase(names: string[], pools: Pool[]) {
  for (const line of [...names].reverse()) {
    let best: { len: number; pool: string; base: string } | undefined;
    const words = ` ${line} `;
    for (const p of pools) for (const b of p.bases) {
      const len = b.zh && line.includes(b.zh) ? b.zh.length : words.includes(` ${b.en} `) ? b.en.length : 0;
      if (len > (best?.len ?? 0)) best = { len, pool: p.id, base: b.en };
    }
    if (best) return best;
  }
  return undefined;
}

// --- 詞綴比對
const NUM = String.raw`([+-]?\d+(?:\.\d+)?)(?:\(([^)]*)\))?`;
const squash = (s: string) => s.replace(/\s+/g, '').replace(/,(?=\d{3})/g, '').toLowerCase();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cache = new Map<string, RegExp>();
function pattern(template: string): RegExp {
  let re = cache.get(template);
  if (!re) {
    // 數字前的加號有時會省略，統一交給 NUM 處理
    re = new RegExp('^' + squash(template).split(/\+?#/).map(escapeRe).join(NUM) + '$');
    cache.set(template, re);
  }
  return re;
}
/** 去掉行尾的 (crafted)、(desecrated) 這類標記，但保留數值範圍。 */
const untag = (s: string) => s.replace(/\s*[(（][^()（）\d]*[)）]\s*$/, '');

/** 詞綴裡的一個數字；進階複製會在後面括號附上該階的範圍 */
interface Num { n: number; range?: [number, number] }
function numbers(groups: (string | undefined)[]): Num[] {
  const out: Num[] = [];
  for (let i = 0; i < groups.length; i += 2) {
    const r = groups[i + 1]?.match(/^([+-]?[\d.]+)[-–—]([+-]?[\d.]+)$/);
    out.push({ n: Number(groups[i]), ...(r && { range: bounds(r[1]!, r[2]!) }) });
  }
  return out;
}
const bounds = (a: string, b = a): [number, number] => { const v = [a, b].map(x => Math.abs(Number(x))); return [Math.min(...v), Math.max(...v)]; };

function matchLines(m: ModDef, lines: string[]): Num[] | null {
  const parts = m.tx ?? m.en.split(' / ').map(e => [e]);
  if (parts.length !== lines.length) {
    // 長句在遊戲裡可能折行，接起來再比一次
    const line = squash(lines.map(untag).join(''));
    for (const k of [0, 1]) {
      const whole = parts.every(p => p[k]) && line.match(pattern(parts.map(p => p[k]).join('')));
      if (whole) return numbers(whole.slice(1));
    }
    return null;
  }
  const nums: Num[] = [];
  for (let i = 0; i < parts.length; i++) {
    const line = squash(untag(lines[i]!));
    const hit = parts[i]!.map(t => line.match(pattern(t))).find(Boolean);
    if (!hit) return null;
    nums.push(...numbers(hit.slice(1)));
  }
  return nums;
}

interface Fit { tiers: number[]; /** 遊戲寫的範圍和資料完全相同 */ exact: boolean }
/**
 * 符合的階級，1 是最好。相鄰階級的數值會重疊，所以先比遊戲附的範圍；沒有範圍才看數值，可能不只一階。
 * 遊戲標示的階級方向改過版，只用來在這些候選裡挑，不直接採用。
 */
function fit(m: ModDef, nums: Num[], shown?: number): Fit {
  const search = (list: Num[], ok: (range: [number, number], x: Num) => boolean) => m.tiers.flatMap((t, i) => (t.v.length === list.length && t.v.every((r, k) => ok(bounds(...(r.split('–') as [string, string?])), list[k]!)) ? [i + 1] : []));
  const within = (r: [number, number], x: Num) => Math.abs(x.n) >= r[0] && Math.abs(x.n) <= r[1];
  const same = (r: [number, number], x: Num) => (x.range ? x.range[0] === r[0] && x.range[1] === r[1] : within(r, x));
  // 中英文的數字順序可能不同，原順序對不到再換順序
  const orders = nums.length > 1 && nums.length < 4 ? [nums, ...nums.map((_, k) => [...nums.slice(k), ...nums.slice(0, k)]), [...nums].reverse()] : [nums];
  const first = (ok: typeof within) => orders.map(o => search(o, ok)).find(x => x.length) ?? [];
  const byRange = nums.some(x => x.range) ? first(same) : [], tiers = byRange.length ? byRange : first(within);
  return { tiers: shown && tiers.includes(shown) ? [shown] : tiers, exact: byRange.length > 0 };
}
const tierField = ({ tiers }: Fit): Pick<ItemMod, 'tier' | 'tiers'> => (tiers.length === 1 ? { tier: tiers[0]! } : tiers.length ? { tiers } : {});

/** 顯示用的階級，分不出是哪一階時寫成 T1–T2 */
export const tierName = (m: ItemMod) => (m.tier ? `T${m.tier}` : m.tiers ? `T${m.tiers[0]}–T${m.tiers.at(-1)}` : '');
/** 確定達到要求的階級；分不出時以最差的算 */
export const meets = (m: ItemMod, min: number) => { const worst = m.tier ?? m.tiers?.at(-1); return worst != null && worst <= min; };
/** 確定低於要求的階級；分不出時以最好的算 */
export const falls = (m: ItemMod, min: number) => { const best = m.tier ?? m.tiers?.[0]; return best != null && best > min; };

function identify(pool: Pool, lines: string[], side?: Side, shown?: number) {
  const hits = pool.mods
    .filter(m => (side ? m.t === side : m.t !== 'x'))
    .flatMap(m => { const nums = matchLines(m, lines); return nums ? [{ m, ...fit(m, nums, shown) }] : []; });
  // 同文字的詞綴（例如褻瀆版）以範圍相同的優先，再來是數值落在範圍內的
  return hits.sort((a, b) => Number(b.exact) - Number(a.exact) || Number(b.tiers.length > 0) - Number(a.tiers.length > 0) || Number(!!a.m.src) - Number(!!b.m.src));
}

function detailedMods(lines: string[], pool: Pool): ItemMod[] {
  const out: ItemMod[] = [];
  for (let i = 0; i < lines.length; i++) {
    const head = lines[i]!;
    if (!/^\{.*\}$/.test(head)) continue;
    const side: Side | null = /前綴|Prefix/i.test(head) ? 'p' : /後綴|Suffix/i.test(head) ? 's' : null;
    const body: string[] = [];
    while (i + 1 < lines.length && !/^\{/.test(lines[i + 1]!) && !SEPARATOR.test(lines[i + 1]!)) body.push(lines[++i]!);
    // 括號整行是遊戲附的名詞解釋，不是詞綴
    const text = body.filter(l => !/^[(（].*[)）]$/.test(l));
    if (!side || !text.length) continue;
    const shown = head.match(/(?:階級|Tier)\s*[:：]\s*(\d+)/i)?.[1];
    const hit = identify(pool, text, side, shown ? Number(shown) : undefined)[0];
    out.push({ side, text: text.join(' / '), ...(hit && { id: hit.m.id, ...tierField(hit) }) });
  }
  return out;
}

/** 一般複製不分前後綴，而且同類數值會加總，所以只收唯一且數值吻合的結果；一般詞綴優先於特殊來源。 */
function plainMods(lines: string[], pool: Pool): ItemMod[] {
  const start = lines.findIndex(l => ILVL.test(l));
  if (start < 0) return [];
  const out: ItemMod[] = [];
  for (const l of lines.slice(start + 1)) {
    if (SEPARATOR.test(l) || /[(（](?:implicit|rune|enchant|固定|符文|附魔)[^()（）]*[)）]$/i.test(l)) continue;
    const all = identify(pool, [l]).filter(h => h.tiers.length);
    const regular = all.filter(h => !h.m.src);
    const hits = regular.length ? regular : all;
    if (hits.length === 1) out.push({ side: hits[0]!.m.t, text: l, id: hits[0]!.m.id, ...tierField(hits[0]!) });
  }
  return out;
}

/** 汙染附魔：行尾標 (enchant) 或 (附魔)，不分前後綴。 */
function enchants(lines: string[], pool: Pool): ItemMod[] {
  return lines.filter(l => /[(（](?:enchant|附魔)[)）]$/i.test(l)).flatMap(l => {
    const hit = identify(pool, [l], 'x')[0];
    return hit ? [{ side: 'x' as const, text: untag(l), id: hit.m.id, ...tierField(hit) }] : [];
  });
}

/** 不是物品文字時回傳 null；是物品但認不出類別時 pool 為空。 */
export function parseItem(text: string, pools: Pool[]): ParsedItem | null {
  if (!looksLikeItem(text)) return null;
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const out: ParsedItem = { corrupted: lines.some(l => /^(?:已汙染|已污染|Corrupted)$/i.test(l)), detailed: false, mods: [] };
  const ilvl = text.match(ILVL);
  if (ilvl) out.ilvl = Math.min(100, Number(ilvl[1]));

  const cut = lines.findIndex(l => SEPARATOR.test(l));
  const head = lines.slice(0, cut < 0 ? 6 : cut);
  const className = head.map(l => l.match(CLASS_LINE)?.[1]).find(Boolean);
  const rarity = head.map(l => l.match(RARITY_LINE)?.[1]).find(Boolean);
  if (rarity) out.rarity = RARITIES[rarity.trim().toLowerCase()];
  const names = head.filter(l => !CLASS_LINE.test(l) && !RARITY_LINE.test(l));
  if (names[0]) out.name = names[0];
  if (className) out.className = className.trim();
  if (names.length) out.typeLine = names.at(-1);

  // 通貨、寶石的稀有度不是裝備的，也沒有物等，不處理。有物等的照樣讀，沒見過的稀有度寫法才不會擋掉裝備
  if (rarity && !out.rarity && !out.ilvl) return out;
  const byClass = className ? findPoolByClass(className, text, pools) : undefined;
  const base = findBase(names, byClass ? [byClass] : pools) ?? (byClass ? findBase(names, pools) : undefined);
  out.pool = base?.pool ?? byClass?.id;
  out.base = base?.base;

  const pool = pools.find(p => p.id === out.pool);
  if (pool) {
    const body = lines.slice(Math.max(cut, 0));
    out.detailed = body.some(l => /^\{.*(?:前綴|後綴|Prefix|Suffix).*\}$/i.test(l));
    out.mods = out.detailed ? detailedMods(body, pool) : plainMods(body, pool);
    out.mods.push(...enchants(body, pool));
  }
  return out;
}
