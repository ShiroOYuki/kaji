// 停手目標：依配方的目標和物品上已有的詞綴，算出還缺什麼、能不能停手。
import { exclusive } from './groups';
import { tr } from './i18n';
import { meets } from './item';
import type { Row } from './rows';
import type { Goal, ItemMod, ModDef, ParsedItem, Pool, Recipe, Side } from './types';

/** 稀有裝備每側最多 3 條，魔法 1 條。普通裝備還沒敲，用稀有的上限規劃 */
export const slotLimit = (item: Pick<ParsedItem, 'rarity'>) => (item.rarity === 'magic' ? 1 : 3);

export interface GoalState {
  goal: Goal;
  /** 還缺幾條；0 是達成 */
  missing: number;
  /** 已有但階級低於配方要求的 */
  weak: ItemMod[];
  /** 還能敲出目標詞綴的那幾側；空的代表要先移除詞綴 */
  sides: Side[];
}

export interface Verdict {
  /** done 可以停手；go 繼續敲；stuck 要先移除詞綴；unsure 複製的文字分不出前後綴；none 沒有設目標；locked 已汙染 */
  state: 'done' | 'go' | 'stuck' | 'unsure' | 'none' | 'locked';
  goals: GoalState[];
  /** 每側還剩幾格；分不出前後綴時沒有 */
  free?: Record<'p' | 's', number>;
}

/** 這條詞綴是還缺的目標。已滿也照樣標：魔法升稀有、或移除一條之後，要找的仍是它；另一側還有空格能達成時才不標已滿的這側 */
export function recommends(v: Verdict, { mod, ...r }: Pick<Row, 'mod' | 'present' | 'conflict' | 'blocked' | 'best'>): boolean {
  if (v.state === 'locked' || r.present || r.conflict || r.blocked || r.best < 0) return false;
  return v.goals.some(g => g.missing > 0 && g.goal.mods.includes(mod.id) && (!g.sides.length || g.sides.includes(mod.t)));
}

export const goalText = (g: Goal, n = g.n) => (n > 1 ? tr('{n} 條{name}', { n, name: tr(g.name) }) : tr(g.name));

export function judge(pool: Pool, recipe: Recipe | undefined, item: ParsedItem): Verdict {
  const sure = item.detailed || item.rarity === 'normal';
  const count = (t: Side) => item.mods.filter(m => m.side === t).length;
  // 魔法裝備之後可以升成稀有，所以目標湊不湊得齊用 3 格判斷
  const room = { p: Math.max(0, 3 - count('p')), s: Math.max(0, 3 - count('s')) };
  const byId = new Map(pool.mods.map(m => [m.id, m]));
  const owned = item.mods.flatMap(m => { const def = m.id ? byId.get(m.id) : undefined; return def ? [{ def, m }] : []; });
  const minTier = new Map(recipe?.mods.map(m => [m.id, m.minTier]));
  const reaches = ({ def, m }: (typeof owned)[number]) => { const min = minTier.get(def.id); return !min || meets(m, min); };
  const open = (d: ModDef) => d.t !== 'x' && room[d.t] > 0 && !owned.some(o => o.def.id === d.id || exclusive(o.def, d));

  const goals = (recipe?.goals ?? []).map((goal): GoalState => {
    const hits = owned.filter(o => goal.mods.includes(o.def.id));
    const missing = Math.max(0, goal.n - hits.filter(reaches).length);
    const sides = missing ? [...new Set(goal.mods.flatMap(id => { const d = byId.get(id); return d && open(d) ? [d.t] : []; }))] : [];
    return { goal, missing, weak: missing ? hits.filter(o => !reaches(o)).map(o => o.m) : [], sides };
  });

  const left = goals.filter(g => g.missing);
  // 只能放在同一側的目標加起來超過空格，也要先移除
  const need = (t: 'p' | 's') => left.filter(g => g.sides.length === 1 && g.sides[0] === t).reduce((s, g) => s + g.missing, 0);
  const cramped = left.some(g => !g.sides.length) || need('p') > room.p || need('s') > room.s;
  const state = item.corrupted ? 'locked' : !goals.length ? 'none' : !left.length ? 'done' : !sure ? 'unsure' : cramped ? 'stuck' : 'go';
  const limit = slotLimit(item);
  return { state, goals, ...(sure && { free: { p: Math.max(0, limit - count('p')), s: Math.max(0, limit - count('s')) } }) };
}
