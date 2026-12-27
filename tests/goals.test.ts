import { describe, expect, it } from 'vitest';
import { advise, exclusive, grouped, judge, recommends, rows, sections, slotLimit, tierOdds, validate, wrap, type ItemMod, type ParsedItem, type Recipe } from '../src/core';
import { pool, pools, recipes } from './data';

const boots = pool('boots-int');
const base = recipes.find(r => r.id === 'top-boots-int')!;
const id = (en: RegExp) => boots.mods.find(m => !m.src && en.test(m.en))!;
const [speed, life, fire, cold] = [/Movement Speed/, /to maximum Life/, /to Fire Resistance/, /to Cold Resistance/].map(id);
const own = (m: typeof speed, tier = 1): ItemMod => ({ id: m!.id, text: m!.zh, side: m!.t, tier }) as ItemMod;
const item = (mods: ItemMod[], over: Partial<ParsedItem> = {}) => ({ pool: boots.id, ilvl: 82, rarity: 'rare', detailed: true, mods, ...over }) as ParsedItem;

describe('停手判斷', () => {
  it('目標都有才說停手', () => {
    expect(judge(boots, base, item([own(speed), own(life), own(fire), own(cold)]))).toMatchObject({ state: 'done', free: { p: 1, s: 1 } });
    const v = judge(boots, base, item([own(speed), own(fire)]));
    expect(v.state).toBe('go');
    expect(v.goals.map(g => g.missing)).toEqual([0, 1, 1]);
  });
  it('階級不夠算沒達標，而且要先換掉', () => {
    const v = judge(boots, base, item([own(speed, 5)]));
    expect(v.state).toBe('stuck');
    expect(v.goals[0]!.weak).toHaveLength(1);
  });
  it('後綴滿了又缺抗性，要先移除', () => {
    const others = boots.mods.filter(m => !m.src && m.t === 's' && !base.goals!.some(g => g.mods.includes(m.id))).slice(0, 3);
    expect(judge(boots, base, item([own(speed), own(life), ...others.map(m => own(m))])).state).toBe('stuck');
  });
  it('一般複製分不出剩幾格；目標都有時仍能說停手', () => {
    expect(judge(boots, base, item([own(speed)], { detailed: false }))).toMatchObject({ state: 'unsure' });
    expect(judge(boots, base, item([own(speed), own(life), own(fire), own(cold)], { detailed: false })).state).toBe('done');
  });
  it('汙染、沒設目標、魔法裝備', () => {
    expect(judge(boots, base, item([], { corrupted: true })).state).toBe('locked');
    expect(judge(boots, { ...base, goals: [] }, item([])).state).toBe('none');
    expect(judge(boots, base, item([own(speed)], { rarity: 'magic' })).free).toEqual({ p: 0, s: 1 });
    expect(slotLimit({ rarity: 'rare' })).toBe(3);
  });
});

describe('內建目標', () => {
  it('每份都有目標，用得到、放得下', () => {
    for (const r of recipes) {
      const p = pool(r.pool);
      expect(r.goals?.length, r.id).toBeGreaterThan(0);
      // 通用配方不限物等，階級要求可以高於它
      expect(advise(r, p).filter(a => !a.includes('要物等')), r.id).toEqual([]);
      expect(judge(p, r, { pool: p.id, rarity: 'normal', mods: [] } as unknown as ParsedItem).state, r.id).toBe('go');
    }
  });
  it('匯入時略過不存在的 id、截斷過大的數量', () => {
    const o = validate(wrap([{ ...base, goals: [{ name: '測試', n: 9, mods: [speed!.id, 'nope'] }] } as Recipe]), pools);
    expect(o.recipes[0]!.goals).toEqual([{ name: '測試', n: 1, mods: [speed!.id] }]);
    expect(o.warnings.join()).toContain('nope');
  });
});

describe('推薦標示', () => {
  const tagged = (r: Recipe, it: ParsedItem) => { const p = pool(r.pool), v = judge(p, r, it); return { v, ids: (['p', 's'] as const).flatMap(t => grouped(p, t, rows(p, t, r, { ilvl: it.ilvl!, base: '', present: it.mods })).filter(g => g.rank && g.rank <= 10).flatMap(g => g.rows).filter(x => recommends(v, x)).map(x => x.mod.id)) }; };
  it('每一類裝備：空的、魔法前後綴已滿，每個還缺的目標都看得到推薦', () => {
    for (const r of recipes) {
      const p = pool(r.pool), wanted = r.goals!.flatMap(g => g.mods), defs = p.mods.filter(m => wanted.includes(m.id));
      const filler = (t: 'p' | 's') => p.mods.find(m => m.t === t && !m.src && !wanted.includes(m.id) && !defs.some(d => exclusive(d, m)))!;
      const mods = [filler('p'), filler('s')].map(m => own(m));
      for (const it of [{ rarity: 'normal', mods: [] }, { rarity: 'magic', mods, detailed: true }]) {
        const { v, ids } = tagged(r, { pool: p.id, ilvl: 82, ...it } as unknown as ParsedItem);
        for (const g of v.goals) expect(g.goal.mods.some(id => ids.includes(id)), `${r.id} ${it.rarity} ${g.goal.name}`).toBe(true);
      }
    }
  });
  it('稀有已滿仍標出要找的；已汙染不標', () => {
    const others = boots.mods.filter(m => !m.src && m.t === 's' && !base.goals!.some(g => g.mods.includes(m.id))).slice(0, 3).map(m => own(m));
    expect(tagged(base, item([own(speed), ...others])).ids).toContain(fire!.id);
    expect(tagged(base, item([], { corrupted: true })).ids).toEqual([]);
  });
});

describe('各階級機率', () => {
  it('全部類別：各階加總等於該詞綴的機率，出不了的階級是 0', () => {
    for (const p of pools) for (const ilvl of [20, 82]) for (const t of ['p', 's'] as const) {
      for (const r of rows(p, t, undefined, { ilvl, base: '' })) {
        const odds = tierOdds(p, r.mod, { ilvl, base: '' });
        expect(odds).toHaveLength(r.mod.tiers.length);
        if (r.mod.src) { expect(odds.every(o => o.chance === null)).toBe(true); continue; }
        odds.forEach((o, i) => { expect(o.reachable, `${p.id} ${r.mod.id}`).toBe(r.mod.tiers[i]!.l <= ilvl && !r.blocked); if (!o.reachable) expect(o.chance ?? 0).toBe(0); });
        if (r.chance != null) expect(odds.reduce((s, o) => s + (o.chance ?? 0), 0), `${p.id} ${r.mod.id}`).toBeCloseTo(r.chance, 9);
      }
    }
  });
});

it('完整詞綴頁：每一類的每條詞綴剛好出現一次，互斥的才併在一起', () => {
  for (const p of pools) {
    const all = sections(p).flatMap(s => Object.values(s.sides).flat());
    expect(all.flat().map(m => m.id).sort(), p.id).toEqual(p.mods.map(m => m.id).sort());
    for (const c of all) for (const a of c) for (const b of c) expect(a === b || exclusive(a, b)).toBe(true);
  }
});
