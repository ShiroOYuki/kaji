import { describe, expect, it } from 'vitest';
import { exclusive, grouped, groups, MIN_RANKED, noteText, percent, pickRecipe, poolWeight, prompt, ranked, rivals, rows, validate, wrap, type Recipe } from '../src/core';
import { pool, pools, recipes } from './data';

const wand = pool('wand');
const recipe = (over: Partial<Recipe> = {}): Recipe => ({
  id: 'r', name: 'r', pool: 'wand', bases: [], target: '', minIlvl: 1, updated: '2026-12-26', stop: [], notes: '', sources: [],
  mods: [{ id: 'DamageGainedAsFire', priority: 'good' }, { id: 'WandMoreSpellDamage', priority: 'must', minTier: 1 }], ...over,
});

describe('內建配方', () => {
  it('全部通過驗證，每邊排到前十大項，不足十項就全排', () => {
    const o = validate(wrap(recipes), pools);
    expect(o.errors).toEqual([]);
    expect(o.recipes).toHaveLength(recipes.length);
    expect(recipes.filter(r => { const k = ranked(r, pool(r.pool)); return k.p.short || k.s.short; }).map(r => r.id)).toEqual([]);
  });
  it('每個類別都有通用排序', () => expect(pools.filter(p => !pickRecipe(recipes, p.id, '', () => false)).map(p => p.id)).toEqual([]));
});

describe('匯入', () => {
  it('匯出再匯入內容不變', () => expect(validate(JSON.stringify(wrap(recipes)), pools).recipes).toEqual(recipes));
  it('接受 ``` 包住的單一配方', () => expect(validate('好的：\n```json\n' + JSON.stringify(recipe()) + '\n```', pools).recipes).toHaveLength(1));
  it('擋下壞輸入而不丟例外', () => {
    for (const bad of ['', '{', '[]', '[null]', '{"recipes":[{"pool":"nope","mods":[]}]}', 'null', '42']) {
      const o = validate(bad, pools);
      expect(o.recipes, bad).toEqual([]);
      expect(o.errors.length, bad).toBeGreaterThan(0);
    }
  });
  it('id 不能逃出資料夾，大小寫相同也算重複', () => {
    expect(validate(recipe({ id: '../../evil' }), pools).recipes[0]!.id).toMatch(/^r-/);
    expect(validate([recipe({ id: 'Abc' }), recipe({ id: 'abc' })], pools).recipes).toHaveLength(1);
  });
  it('priority 不接受原型鏈上的名稱', () => {
    expect(validate(recipe({ mods: [{ id: 'DamageGainedAsFire', priority: 'toString' as never }] }), pools).recipes[0]!.mods).toEqual([]);
  });
});

describe('排序與機率', () => {
  it('必要在前，名次連續', () => {
    const r = rows(wand, 'p', recipe(), { ilvl: 82, base: '' });
    expect(r.slice(0, 2).map(x => [x.mod.id, x.rank])).toEqual([['WandMoreSpellDamage', 1], ['DamageGainedAsFire', 2]]);
  });
  it('同側機率加總為 1，扣掉已有詞綴後仍是 1', () => {
    const present = [{ side: 'p' as const, text: '', id: 'WandMoreSpellDamage' }];
    for (const ctx of [{ ilvl: 82, base: '' }, { ilvl: 40, base: 'Withered Wand' }, { ilvl: 82, base: '', present }]) {
      expect(rows(wand, 'p', undefined, ctx).reduce((s, r) => s + (r.chance ?? 0), 0)).toBeCloseTo(1);
    }
    expect(poolWeight(wand, 'p', 82, '', ['WandMoreSpellDamage'])).toBeLessThan(poolWeight(wand, 'p', 82, ''));
  });
  it('物等不足時標示出不了要求的階級', () => {
    const r = rows(wand, 'p', recipe(), { ilvl: 40, base: '' })[0]!;
    expect(r.tooLow).toBe(true);
    expect(r.goalChance).toBe(0);
  });
  it('基底敲不出的詞綴會標出來', () => {
    expect(rows(wand, 's', undefined, { ilvl: 82, base: 'Withered Wand' }).filter(r => r.blocked).length).toBeGreaterThan(0);
  });
  it('指定基底的配方優先於通用排序，自己的優先於內建', () => {
    expect(pickRecipe(recipes, 'wand', 'Dueling Wand', () => false)).toBe('dueling-wand-crit-caster');
    expect(pickRecipe([...recipes, recipe()], 'wand', '', id => id === 'r')).toBe('r');
  });
  it('百分比格式', () => expect([0.5, 0.05, 0.005, 0.0005, 0].map(percent)).toEqual(['50%', '5.0%', '0.50%', '<0.1%', '0%']));
});

describe('收錄範圍', () => {
  const zh = (id: string, src?: string) => pool(id).mods.filter(m => !src || m.src === src).map(m => m.zh);
  it('每種鞋子都有鮮血標記的免疫冰緩、無法被冰凍', () => {
    for (const p of pools.filter(x => x.id.startsWith('boots-'))) expect(zh(p.id, 'bloodmark'), p.id).toEqual(expect.arrayContaining(['免疫冰緩', '無法被冰凍', '賦予技能：分解']));
  });
  it('特殊來源都寫得出取得方式，id 不重複', () => {
    expect(pools.flatMap(p => p.mods.filter(m => m.src && !['desecrated', 'genesis'].includes(m.src) && !m.from).map(m => p.id + '/' + m.id))).toEqual([]);
    expect(pools.filter(p => new Set(p.mods.map(m => m.id)).size !== p.mods.length).map(p => p.id)).toEqual([]);
  });
  it('每個類別都有汙染附魔，而且不算前後綴', () => expect(pools.filter(p => !p.mods.some(m => m.src === 'corrupted' && m.t === 'x')).map(p => p.id)).toEqual([]));
});

describe('大項', () => {
  const find = (id: string, side: 'p' | 's', name: string) => groups(pool(id), side).find(g => g.zh === name)!;
  it('每條詞綴剛好屬於一個大項', () => {
    for (const p of pools) for (const t of ['p', 's', 'x'] as const) {
      expect(groups(p, t).flatMap(g => g.mods.map(m => m.id)).sort(), p.id + t).toEqual(p.mods.filter(m => m.t === t).map(m => m.id).sort());
      expect(new Set(groups(p, t).map(g => g.key)).size).toBe(groups(p, t).length);
    }
  });
  it('三抗可並存，技能等級與異常狀態持續時間互斥', () => {
    expect(find('boots-int', 's', '元素抗性')).toMatchObject({ kind: 'similar', mods: [{ id: 'FireResistance' }, { id: 'ColdResistance' }, { id: 'LightningResistance' }] });
    expect(find('amulet', 's', '技能等級').kind).toBe('exclusive');
    expect(find('boots-int', 's', '異常狀態持續時間').kind).toBe('exclusive');
    expect(find('boots-int', 's', '鮮血標記').kind).toBe('exclusive');
  });
  it('特殊取得的詞綴不和一般詞綴同組，一般詞綴也不混進特殊取得', () => {
    for (const p of pools) for (const t of ['p', 's'] as const) for (const g of groups(p, t)) {
      expect(new Set(g.mods.map(m => m.src)), `${p.id} ${g.zh}`).toEqual(new Set([g.special]));
    }
    expect(groups(pool('boots-int'), 's').filter(g => g.special).map(g => g.zh)).toEqual(expect.arrayContaining(['鮮血標記', '元素與混沌雙抗']));
  });
  it('分組後仍寫得出互斥對象', () => {
    for (const p of pools) for (const m of p.mods.filter(x => x.t !== 'x')) {
      const own = groups(p, m.t).find(g => g.mods.includes(m))!;
      const foes = p.mods.filter(x => exclusive(x, m)), r = rivals(p, m);
      expect(r.all.length > 0, m.id).toBe(foes.length > 0);
      // 部分互斥的成員，以及和組外互斥的特殊詞綴，都要在旁邊寫明
      if (foes.some(x => own.mods.includes(x)) && own.kind === 'mixed' || m.src && foes.some(x => !own.mods.includes(x))) expect(r.inline.length, `${p.id} ${m.id}`).toBeGreaterThan(0);
    }
  });
  it('同名的互斥對象看得出是另一條', () => {
    for (const p of pools) for (const m of p.mods) expect(rivals(p, m).all, `${p.id} ${m.id}`).not.toContain(m.zh);
  });
  it('備註不重複取得方式，自己寫的保留', () => {
    const p = pool('boots-int'), of = (id: string) => p.mods.find(m => m.id.startsWith(id))!;
    expect(noteText(of('IncreasedRunicWard@alloy'), '君主合金')).toBe('');
    expect(noteText(of('MetresToDodgeRollDistance@chronomancy'), '先嵌烏特雷的星空才會出')).toBe('');
    expect(noteText(of('ImmuneToChill@bloodmark'), '冰系常用；用血瓶換掉一條後綴，重鑄時隨機出')).toBe('冰系常用');
    expect(noteText(of('MovementVelocity'), '攻略建議至少 30%')).toBe('攻略建議至少 30%');
  });
  it('一大項只占一個名次', () => {
    const p = pool('boots-int'), r = recipes.find(x => x.id === 'top-boots-int')!;
    const g = grouped(p, 's', rows(p, 's', r, { ilvl: 82, base: '' }));
    expect(g[0]).toMatchObject({ rank: 1, group: { zh: '元素抗性' } });
    expect(g[0]!.rows.filter(x => x.rank === 1)).toHaveLength(3);
    const n = Math.min(MIN_RANKED, groups(p, 's').length);
    expect(g.filter(x => x.rank).map(x => x.rank)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    // 特殊取得的和一般詞綴一起排名
    expect(g.find(x => x.group.zh === '鮮血標記')!.rank).toBeLessThanOrEqual(MIN_RANKED);
  });
  it('已有的詞綴會排除互斥的，機率仍加總為 1', () => {
    const p = pool('boots-int');
    const list = rows(p, 's', undefined, { ilvl: 82, base: '', present: [{ side: 's', text: '', id: 'ReducedChillDuration' }] });
    expect(list.find(x => x.mod.id === 'ReducedFreezeDuration')).toMatchObject({ chance: null, conflict: { id: 'ReducedChillDuration' } });
    expect(list.find(x => x.mod.id === 'ColdResistance')!.conflict).toBeUndefined();
    expect(list.reduce((s, r) => s + (r.chance ?? 0), 0)).toBeCloseTo(1);
    const [a, b] = ['FireResistance', 'ColdResistance'].map(id => p.mods.find(m => m.id === id)!);
    expect(exclusive(a!, b!)).toBe(false);
  });
});

it('給 AI 的說明包含全部詞綴 id', () => {
  const text = prompt(wand);
  expect(wand.mods.every(m => text.includes(m.id))).toBe(true);
});
