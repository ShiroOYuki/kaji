// 完整詞綴頁的分區，排法參考 poe2db：先基礎，再依取得方式分區；區內前綴在左、後綴在右，互斥的排在一起。
import { exclusive } from './groups';
import type { ModDef, Pool, SourceKind } from './types';

export interface Section {
  key: string;
  src?: SourceKind;
  /** 符文區要分是哪個符文 */
  from?: string;
  /** 一個元素是一組互斥的詞綴，只有一條代表沒有互斥 */
  sides: Partial<Record<ModDef['t'], ModDef[][]>>;
}

const ORDER: (SourceKind | undefined)[] = [undefined, 'bloodmark', 'rune', 'desecrated', 'essence', 'alloy', 'genesis', 'otherworldly', 'corrupted', 'sacrifice'];

export function sections(pool: Pool): Section[] {
  const out = new Map<string, Section>();
  for (const src of ORDER) for (const m of pool.mods.filter(x => x.src === src)) {
    const from = src === 'rune' ? m.from : undefined, key = [src ?? 'base', from].filter(Boolean).join(':');
    let s = out.get(key);
    if (!s) out.set(key, s = { key, ...(src && { src }), ...(from && { from }), sides: {} });
    const list = (s.sides[m.t] ??= []), hit = list.find(c => c.every(x => exclusive(x, m)));
    if (hit) hit.push(m); else list.push([m]);
  }
  return [...out.values()];
}
