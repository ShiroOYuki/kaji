// Kaji 配方格式：驗證、匯出、權重、給 AI 的說明。
// 桌面程式和 skill 的 scripts/validate.mjs 共用這一份（由 tools/build-skill.mjs 打包）。
import { groupName, groups, KIND, SOURCE } from './groups';
import { getLang, itemNames, recipeName, tr } from './i18n';
import type { Goal, ModDef, Pool, Priority, Recipe, RecipeMod, Side, SourceKind } from './types';

export const PRIORITY: Record<Priority, string> = { must: '必要', good: '優先', ok: '可用', avoid: '避開' };
/** 各種取得方式的共通說明 */
export const HOW: Partial<Record<SourceKind, string>> = {
  desecrated: '用褻瀆通貨，再到靈魂之井揭露', genesis: '創生之樹產出的裝備', bloodmark: '用血瓶換掉一條後綴，重鑄時隨機出一個', rune: '先嵌這個符文才會出',
};
export const howToGet = (m: ModDef) => (m.src ? m.from ? itemNames(m.from) : tr(HOW[m.src] ?? SOURCE[m.src]) : '');
/** 取得方式會自動標示，備註裡重複的部分不顯示（早期內建配方的備註有寫，存成自己的配方後還留著）。 */
export function noteText(m: ModDef, note = ''): string {
  // 內建備註由短句組成，逐句翻譯；自己寫的查不到就維持原樣
  const say = (parts: string[]) => (getLang() === 'zh-Hant' ? parts.join('，') : parts.map(x => tr(x.trim())).join('; '));
  if (!m.src) return getLang() === 'zh-Hant' ? note : say(note.split(/[，；]/));
  const known = `${m.from ?? ''}、${HOW[m.src] ?? ''}`;
  return say(note.split(/[，；]/).filter(x => !known.includes(x) && !/^(?:特殊來源|.*取得|先嵌.*才會出|.*血瓶換掉一條後綴)$/.test(x)));
}
export const SIDE: Record<Side, string> = { p: '前綴', s: '後綴', x: '汙染附魔' };
/** 每邊要排出的大項數；「避開」不算，該類別不足十項就全排。 */
export const MIN_RANKED = 10;

const pad = (n: number) => String(n).padStart(2, '0');
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const newId = () => 'r-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const wrap = (recipes: Recipe[]) => ({ format: 'kaji-recipe', version: 1, recipes });

const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const list = (v: unknown, n: number, len: number) => (Array.isArray(v) ? v.map(x => str(x, len)).filter(Boolean).slice(0, n) : []);

/** 前綴、後綴各排了幾大項，以及還差幾項。相似或互斥的詞綴算同一大項。 */
export function ranked(recipe: Pick<Recipe, 'mods'>, pool: Pool) {
  const side = (t: Side) => {
    const used = new Set(recipe.mods.filter(m => m.priority !== 'avoid').map(m => m.id));
    const all = groups(pool, t);
    const n = all.filter(g => g.mods.some(m => used.has(m.id))).length;
    return { n, short: Math.max(0, Math.min(MIN_RANKED, all.length) - n) };
  };
  return { p: side('p'), s: side('s') };
}

export const weightAt = (m: ModDef, i: number): number | null => (m.w == null ? null : Array.isArray(m.w) ? m.w[i] ?? null : m.w);

/** 這條詞綴在指定物等能出的權重總和；maxTier 限制只算 T1 到 T(maxTier)。 */
export function weight(m: ModDef, ilvl: number, maxTier?: number): number | null {
  if (m.src || m.w == null) return null;
  return m.tiers.reduce((sum, z, i) => sum + (z.l <= ilvl && (!maxTier || i < maxTier) ? weightAt(m, i) ?? 0 : 0), 0);
}

export const blocked = (pool: Pool, base: string): string[] => pool.bases.find(b => b.en === base)?.no ?? [];

/** 指定物等和基底下，前綴或後綴池的總權重。skip 是已經在物品上、不會再出現的詞綴。 */
export function poolWeight(pool: Pool, side: Side, ilvl: number, base: string, skip: string[] = []): number {
  const no = blocked(pool, base);
  return pool.mods.reduce((sum, m) => sum + (m.t === side && !no.includes(m.id) && !skip.includes(m.id) ? weight(m, ilvl) || 0 : 0), 0);
}

export interface Validation { recipes: Recipe[]; errors: string[]; warnings: string[] }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 輸入可以是字串或物件；接受完整檔案、配方陣列、單一配方，以及包在 ``` 裡的內容。 */
export function validate(input: unknown, pools: Pool[]): Validation {
  const out: Validation = { recipes: [], errors: [], warnings: [] };
  let data: unknown = input;
  if (typeof input === 'string') {
    const m = input.match(/```(?:json)?\s*([\s\S]*?)```/);
    try { data = JSON.parse((m ? m[1]! : input).trim()); }
    catch (e) { out.errors.push(tr('不是有效的 JSON：') + (e as Error).message); return out; }
  }
  const arr: unknown = Array.isArray(data) ? data
    : isObject(data) && Array.isArray(data.recipes) ? data.recipes
    : isObject(data) && data.pool ? [data] : null;
  if (!Array.isArray(arr) || !arr.length) { out.errors.push(tr('找不到配方。最外層要有 recipes 陣列。')); return out; }
  if (isObject(data) && data.format && data.format !== 'kaji-recipe') { out.errors.push(tr('format 是「{format}」，不是 kaji-recipe', { format: String(data.format) })); return out; }
  if (isObject(data) && data.version != null && data.version !== 1) out.warnings.push(tr('版本 {version} 不是目前支援的 1，可能有欄位讀不到', { version: String(data.version) }));

  const seen = new Set<string>();
  arr.forEach((r: unknown, i) => {
    const who = tr('第 {i} 份「{name}」', { i: i + 1, name: (isObject(r) && str(r.name, 40)) || tr('未命名') });
    if (!isObject(r)) { out.errors.push(who + '：' + tr('不是物件')); return; }
    const pool = pools.find(p => p.id === r.pool);
    if (!pool) { out.errors.push(tr('{who}：pool「{pool}」不存在', { who, pool: String(r.pool) })); return; }
    if (!Array.isArray(r.mods)) { out.errors.push(who + '：' + tr('缺少 mods 陣列')); return; }
    let id = str(r.id, 60);
    if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(id)) { out.warnings.push(tr('{who}：id 只能用英數和連字號，已改用新的 id', { who })); id = newId(); }
    // Windows 檔名不分大小寫，只差大小寫的 id 會互相覆蓋
    if (seen.has(id.toLowerCase())) { out.errors.push(tr('{who}：id「{id}」重複', { who, id })); return; }
    seen.add(id.toLowerCase());

    const used = new Set<string>();
    const mods: RecipeMod[] = [];
    r.mods.forEach((m: unknown) => {
      const mid = isObject(m) ? String(m.id) : String(m);
      const def = isObject(m) ? pool.mods.find(x => x.id === m.id) : undefined;
      if (!isObject(m) || !def) { out.warnings.push(tr('{who}：略過不存在的詞綴 id「{mid}」', { who, mid })); return; }
      if (used.has(def.id)) { out.warnings.push(tr('{who}：略過重複的「{id}」', { who, id: def.id })); return; }
      if (typeof m.priority !== 'string' || !Object.hasOwn(PRIORITY, m.priority)) { out.warnings.push(tr('{who}：「{id}」的 priority 無效，已略過', { who, id: def.id })); return; }
      used.add(def.id);
      const o: RecipeMod = { id: def.id, priority: m.priority as Priority };
      if (m.minTier != null) {
        const t = m.minTier;
        if (typeof t === 'number' && Number.isInteger(t) && t >= 1 && t <= def.tiers.length) o.minTier = t;
        else out.warnings.push(tr('{who}：「{id}」只有 T1 到 T{n}，minTier 已移除', { who, id: def.id, n: def.tiers.length }));
      }
      const note = str(m.note, 120);
      if (note) o.note = note;
      mods.push(o);
    });

    const bases = list(r.bases, 40, 60).filter(b => {
      const hit = pool.bases.some(x => x.en === b);
      if (!hit) out.warnings.push(tr('{who}：略過不存在的基底「{b}」', { who, b }));
      return hit;
    });
    for (const b of bases) {
      const no = blocked(pool, b);
      for (const m of mods) if (m.priority !== 'avoid' && no.includes(m.id)) out.warnings.push(tr('{who}：{b} 敲不出「{id}」', { who, b, id: m.id }));
    }
    let goals: Goal[] | undefined;
    if (r.goals != null) {
      if (!Array.isArray(r.goals)) out.warnings.push(tr('{who}：goals 要是陣列，已略過', { who }));
      else goals = r.goals.slice(0, 8).flatMap((g: unknown): Goal[] => {
        const name = isObject(g) ? str(g.name, 20) : '';
        const ids = isObject(g) ? [...new Set(list(g.mods, 80, 120))] : [];
        const known = ids.filter(x => pool.mods.some(m => m.id === x && m.t !== 'x'));
        if (known.length < ids.length) out.warnings.push(tr('{who}：目標「{name}」略過不存在的詞綴 id「{ids}」', { who, name, ids: ids.filter(x => !known.includes(x)).join('、') }));
        if (!isObject(g) || !name || !known.length) { out.warnings.push(tr('{who}：略過沒有名稱或沒有詞綴的目標', { who })); return []; }
        const n = Number(g.n ?? 1);
        return [{ name, n: Number.isInteger(n) && n >= 1 ? Math.min(n, 6, known.length) : 1, mods: known }];
      });
    }
    const rk = ranked({ mods }, pool);
    for (const k of ['p', 's'] as const) if (rk[k].short) out.warnings.push(tr('{who}：{side}只排了 {n} 大項，還差 {short} 項（相似或互斥的詞綴算同一項，不含避開）', { who, side: tr(SIDE[k]), n: rk[k].n, short: rk[k].short }));
    const lv = Number(r.minIlvl);
    out.recipes.push({
      id, name: str(r.name, 80) || tr('未命名配方'), pool: pool.id, bases, target: str(r.target, 120),
      minIlvl: lv >= 1 && lv <= 100 ? Math.round(lv) : 1, updated: str(r.updated, 10) || today(), mods, ...(goals && { goals }),
      stop: list(r.stop, 20, 200), notes: str(r.notes, 1000), sources: list(r.sources, 20, 400),
    });
  });
  return out;
}

/** 能匯入但多半是寫錯的地方，給寫配方的人和 AI 看 */
export function advise(r: Recipe, pool: Pool): string[] {
  const out: string[] = [], def = (id: string) => pool.mods.find(m => m.id === id)!;
  for (const t of ['p', 's'] as const) {
    const must = r.mods.filter(m => m.priority === 'must' && def(m.id).t === t).length;
    if (must > 3) out.push(tr('「{name}」有 {must} 條必要{side}，但一件最多 3 條', { name: recipeName(r, [pool]), must, side: tr(SIDE[t]) }));
    const need = (r.goals ?? []).filter(g => g.mods.every(id => def(id).t === t)).reduce((s, g) => s + g.n, 0);
    if (need > 3) out.push(tr('「{name}」的目標要 {need} 條{side}，但一件最多 3 條', { name: recipeName(r, [pool]), need, side: tr(SIDE[t]) }));
  }
  for (const m of r.mods) {
    const l = m.minTier ? def(m.id).tiers[m.minTier - 1]!.l : 0;
    if (l > r.minIlvl) out.push(tr('「{name}」的 {id} T{tier} 要物等 {l}，高於 minIlvl {minIlvl}', { name: recipeName(r, [pool]), id: m.id, tier: m.minTier!, l, minIlvl: r.minIlvl }));
  }
  return out;
}

const weightText = (m: ModDef) => (m.src || m.w == null ? '權重未知' : `T1 權重 ${m.we ? '約 ' : ''}${weightAt(m, 0)}，全階合計 ${weight(m, 100)}`);
export const modLine = (m: ModDef) => getLang() === 'en'
  ? `${m.id} | ${tr(SIDE[m.t])}${m.src ? ` (${m.t === 'x' ? '' : tr(SOURCE[m.src]) + ': '}${howToGet(m)})` : ''} | ${m.en} | T1=${m.tiers[0]!.v.join(', ') || 'fixed'} (ilvl ${m.tiers[0]!.l}), ${m.tiers.length} tier(s) | ${m.src || m.w == null ? 'weight unknown' : `T1 weight ${m.we ? '~' : ''}${weightAt(m, 0)}, all tiers ${weight(m, 100)}`}`
  : `${m.id} | ${SIDE[m.t]}${m.src && m.t !== 'x' ? '・' + SOURCE[m.src] : ''}${m.src ? `（${howToGet(m)}）` : ''} | ${m.zh} | ${m.en} | T1=${m.tiers[0]!.v.join('、') || '固定'}（物等 ${m.tiers[0]!.l}），共 ${m.tiers.length} 階 | ${weightText(m)}`;

/** 清單依大項分段，讓人和 AI 都看得出哪些算同一名 */
export const modList = (pool: Pool, keep: (m: ModDef) => boolean = () => true) => (['p', 's', 'x'] as const).map(t => groups(pool, t).filter(g => g.mods.some(keep)).map(g =>
  (g.mods.length > 1 ? getLang() === 'en' ? `[${tr(SIDE[t])} group: ${groupName(g)}${g.special ? ` (${tr(SOURCE[g.special])})` : ''}${KIND[g.kind] ? `, ${tr(KIND[g.kind])}` : ''}]\n` : `[${SIDE[t]}大項：${g.zh}${g.special ? `（${SOURCE[g.special]}）` : ''}${KIND[g.kind] ? `，${KIND[g.kind]}` : ''}]\n` : '') + g.mods.filter(keep).map(modLine).join('\n')).join('\n')).filter(Boolean).join('\n');

export function prompt(pool: Pool): string {
  const en = getLang() === 'en';
  const example: Recipe = {
    id: 'my-recipe-id', name: en ? 'Recipe name' : '配方名稱', pool: pool.id, bases: pool.bases.slice(-1).map(b => b.en), target: en ? 'Who buys it, or which build it is for' : '賣給誰或適用流派',
    minIlvl: 80, updated: today(), mods: [{ id: pool.mods[0]!.id, priority: 'must', minTier: 2, note: en ? 'optional' : '選填' }], goals: [{ name: en ? 'Short goal name' : '目標短名', n: 1, mods: [pool.mods[0]!.id] }], stop: [], notes: '', sources: [],
  };
  if (en) return `Turn Path of Exile 2 guides, notes or builds into "Kaji crafting recipe" JSON.

Rules
1. Output a single JSON document and nothing else.
2. pool must be "${pool.id}". Copy mods ids exactly from the list below. If there is no match, leave it out and mention it in notes.
3. The order of the mods array is the priority order. Within the same priority, earlier means more important.
4. priority: must = not worth crafting without it; good = clearly raises the price; ok = acceptable; avoid = filler that wastes a slot.
5. An item has at most 3 prefixes and 3 suffixes, so use at most 3 must prefixes and 3 must suffixes. Still, rank the top 10 groups on each side (avoid does not count; rank all of them if the side has fewer than 10), so the crafter knows what to settle for. Mods listed under the same group share one rank: fire, cold and lightning resistance count as one. Mods with a special source form their own groups but are ranked together with the rest. If the source does not cover enough, fill up with ok and write "assumption" in note.
6. minTier is the lowest acceptable tier, 1 is best. Omit it if the source does not say. Do not guess.
7. goals are the stopping goals: once all are met, crafting can stop. Each goal means "any n of these mods", e.g. two resistances is n: 2 with every resistance id. Keep name under 20 characters. Tier requirements come from minTier above. Goals must fit into 3 prefixes and 3 suffixes. Omit the field if the source does not say.
8. stop lists stopping points, e.g. which combinations can be sold right away. Use an empty array if the source does not say. Do not invent prices.
9. A lower weight is harder to hit. Use it only to judge difficulty, never rank a mod higher because of its weight.
10. Mods marked "Exclusive, pick one" never appear together on one item. A position with parentheses is a special source and needs the item named there. Corruption enchantments take no prefix or suffix slot; ranking them is optional.
11. Mark assumptions in note or notes. sources is optional; only list https URLs you actually read.

Format example
${JSON.stringify(wrap([example]), null, 2)}

Available bases (an empty array means any)
${pool.bases.map(b => b.en).join(', ')}

Available mods: id | position | text | best tier | weight
${modList(pool)}

Content to convert:
`;
  return `你要把 Path of Exile 2 的攻略、筆記或配裝整理成「Kaji 做裝配方」JSON。

規則
1. 只輸出一個 JSON，不要加說明文字。
2. pool 一定是 "${pool.id}"。mods 的 id 只能從下方清單原樣複製，找不到對應的就不要寫，改記在 notes。
3. mods 的陣列順序就是優先順序，同一個 priority 內越前面越重要。
4. priority：must 是沒有就不值得做；good 是有會明顯加價；ok 是可以接受；avoid 是佔位的廢詞。
5. 每件裝備最多 3 條前綴和 3 條後綴，所以 must 的前綴和後綴各不超過 3 條。但前綴和後綴都必須各排到前 10 大項（avoid 不算；該側不足 10 項就全排），讓人在敲不到首選時知道退而求其次選什麼。清單裡標成同一個「大項」的詞綴只占一個名次，火、冰、電三抗就是一項。要特殊方式取得的詞綴自成大項，但和一般詞綴一起排名。來源不夠就用 ok 補滿，並在 note 寫「屬推測」。
6. minTier 是最低可接受的階級，1 是最好。來源沒提到就省略，不要猜。
7. goals 是停手目標，全部達成就可以停手。每個目標是「從 mods 裡任選 n 條」，例如兩條抗性是 n: 2 加上所有抗性的 id。name 用 8 個字以內的短名。階級要求沿用上面的 minTier。每件最多 3 前綴 3 後綴，目標加起來不能超過。來源沒提到就省略這個欄位。
8. stop 是停手點，例如哪些組合可以直接賣。來源沒提到就給空陣列，不要自己編價格。
9. 權重越低越難敲到，只用來判斷難度，不要因為權重高就把詞綴排前面。
10. 標「互斥，只能擇一」的詞綴不會同時出現在一件裝備上，不要當成可以一起湊的組合。位置有括號的是特殊來源，要用括號裡的物品才能取得。汙染附魔不占前後綴，可排可不排。
11. 推測的內容要在 note 或 notes 寫明是推測。sources 可以不填；要填就放實際看過的 https 網址。

格式範例
${JSON.stringify(wrap([example]), null, 2)}

可用基底（bases 用英文名，空陣列代表不限）
${pool.bases.map(b => b.en + (b.zh ? '（' + b.zh + '）' : '')).join('、')}

可用詞綴：id | 位置 | 中文 | 英文 | 最高階 | 權重
${modList(pool)}

接下來是要整理的內容：
`;
}
