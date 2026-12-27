// 把詞綴池、配方和目前物品合成一份排好序的清單，浮窗和主視窗共用。
import { exclusive, groups, rivals, type ModGroup, type Rivals } from './groups';
import { blocked, poolWeight, weight, weightAt } from './recipe';
import type { ItemMod, ModDef, Pool, Priority, Recipe, RecipeMod, Side } from './types';

export interface Context {
  ilvl: number;
  /** 基底英文名，空字串代表不限 */
  base: string;
  /** 物品上已有的詞綴 */
  present?: ItemMod[];
}

export interface Row {
  mod: ModDef;
  entry?: RecipeMod;
  /** 所屬大項在配方裡的名次；避開和未排的沒有 */
  rank?: number;
  /** 目前物等能出的最高階，0 起算；出不了是 -1 */
  best: number;
  /** 這個基底敲不出 */
  blocked: boolean;
  /** 配方要求的階級，目前物等出不了 */
  tooLow: boolean;
  /** 敲出一條同側詞綴時剛好是這條的機率 0–1；沒有權重資料是 null */
  chance: number | null;
  /** 只算到配方最低階級的機率 */
  goalChance: number | null;
  present?: ItemMod;
  /** 物品上已有互斥的詞綴，這條敲不到了 */
  conflict?: ModDef;
  rivals: Rivals;
}

/** 一大項：相似或互斥的一般詞綴合在一起，只占一個名次；特殊取得的和一般的分開成項，但一起排名 */
export interface GroupRow {
  group: ModGroup;
  rank?: number;
  priority?: Priority;
  /** 配方有排的在前 */
  rows: Row[];
  /** 敲出一條同側詞綴時落在這一項的機率 */
  chance: number | null;
}

const ORDER: Record<Priority | 'none', number> = { must: 0, good: 1, ok: 2, none: 3, avoid: 4 };

export function rows(pool: Pool, side: Side, recipe: Recipe | undefined, ctx: Context): Row[] {
  const no = blocked(pool, ctx.base);
  const entries = new Map(recipe?.mods.map((m, i) => [m.id, { m, i }]));
  const present = new Map(ctx.present?.filter(m => m.id).map(m => [m.id!, m]));
  const owned = pool.mods.filter(m => present.has(m.id));
  const conflicts = new Map(pool.mods.flatMap(m => { const by = present.has(m.id) ? undefined : owned.find(o => exclusive(o, m)); return by ? [[m.id, by] as const] : []; }));
  const sum = poolWeight(pool, side, ctx.ilvl, ctx.base, [...present.keys(), ...conflicts.keys()]);

  const list = pool.mods.filter(m => m.t === side).map((mod, index) => {
    const e = entries.get(mod.id);
    const off = no.includes(mod.id);
    const best = mod.tiers.findIndex(t => t.l <= ctx.ilvl);
    const on = present.get(mod.id);
    const odds = (max?: number) => {
      if (off || on || conflicts.has(mod.id) || best < 0 || !sum) return null;
      const w = weight(mod, ctx.ilvl, max);
      return w == null ? null : w / sum;
    };
    const min = e?.m.minTier;
    const row: Row = {
      mod, best, blocked: off, rivals: rivals(pool, mod), chance: odds(), goalChance: min ? odds(min) : null,
      tooLow: !off && min != null && (best < 0 || best + 1 > min),
    };
    if (e) row.entry = e.m;
    if (on) row.present = on;
    const by = conflicts.get(mod.id);
    if (by) row.conflict = by;
    return { row, order: ORDER[e?.m.priority ?? 'none'], pos: e?.i ?? 0, index };
  });
  list.sort((a, b) => a.order - b.order || a.pos - b.pos || Number(a.row.blocked) - Number(b.row.blocked) || a.index - b.index);
  const all = groups(pool, side);
  const ranks = new Map<ModGroup, number>();
  return list.map(({ row }) => {
    if (row.entry && row.entry.priority !== 'avoid') {
      const g = all.find(x => x.mods.includes(row.mod))!;
      if (!ranks.has(g)) ranks.set(g, ranks.size + 1);
      row.rank = ranks.get(g)!;
    }
    return row;
  });
}

/** 把 rows 收成大項；大項的位置與優先度由排最前面的成員決定。 */
export function grouped(pool: Pool, side: Side, list: Row[]): GroupRow[] {
  const out = new Map<ModGroup, GroupRow>();
  const all = groups(pool, side);
  for (const row of list) {
    const group = all.find(g => g.mods.includes(row.mod))!;
    let g = out.get(group);
    if (!g) {
      g = { group, rows: [], chance: null };
      if (row.rank) g.rank = row.rank;
      if (row.entry) g.priority = row.entry.priority;
      out.set(group, g);
    }
    g.rows.push(row);
    if (row.chance != null) g.chance = (g.chance ?? 0) + row.chance;
  }
  return [...out.values()];
}

export interface TierOdds {
  /** 這件的物等能出 */
  reachable: boolean;
  /** 敲出一條同側詞綴時剛好是這一階的機率；出不了是 0，沒有權重資料是 null */
  chance: number | null;
}
/** 各階的機率，由 T1 排起。這條或和它互斥的已經在物品上時，以移除後計算。 */
export function tierOdds(pool: Pool, mod: ModDef, ctx: Context): TierOdds[] {
  const on = pool.mods.filter(m => ctx.present?.some(p => p.id === m.id) && m.id !== mod.id && !exclusive(m, mod));
  const skip = [...on, ...pool.mods.filter(m => on.some(o => exclusive(o, m)))].map(m => m.id);
  const off = blocked(pool, ctx.base).includes(mod.id);
  const sum = poolWeight(pool, mod.t, ctx.ilvl, ctx.base, skip);
  return mod.tiers.map((t, i) => {
    const w = mod.src ? null : weightAt(mod, i), reachable = !off && t.l <= ctx.ilvl;
    return { reachable, chance: w == null ? null : reachable && sum ? w / sum : 0 };
  });
}

export const fits = (r: Recipe, pool: string, base: string) => r.pool === pool && (!base || !r.bases.length || r.bases.includes(base));

/** 換物品時挑配方：設定裡指定的預設最優先，指定這個基底的優先，再來是自己的配方，最後是通用排序。 */
export function pickRecipe(all: Recipe[], pool: string, base: string, isMine: (id: string) => boolean, preferred?: string): string {
  const score = (r: Recipe) => (base && r.bases.includes(base) ? 4 : 0) + (isMine(r.id) ? 2 : 0) + (r.id === 'top-' + pool ? 1 : 0);
  const usable = all.filter(r => fits(r, pool, base));
  if (preferred && usable.some(r => r.id === preferred)) return preferred;
  return usable.sort((a, b) => score(b) - score(a))[0]?.id ?? '';
}

export function fill(template: string, values: string[]): string {
  let i = 0;
  return template.replace(/#/g, () => values[i++] ?? '#');
}

export function percent(p: number): string {
  const v = p * 100;
  return (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v > 0 ? '<0.1' : '0') + '%';
}
