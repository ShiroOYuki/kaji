import { afterEach, expect, it } from 'vitest';
import { advise, getLang, groupName, groups, howToGet, matchLang, modList, noteText, prompt, recipeName, rivals, setLang, shortFrom, tr, validate } from '../src/core';
import en from '../src/core/lang/en';
import { allKeys } from './i18n-keys';
import { pool, pools, recipes } from './data';

afterEach(() => setLang('zh-Hant'));
const han = /\p{Script=Han}/u;

it('畫面上的每一句都有英文，沒有用不到的', () => {
  const keys = allKeys();
  expect(keys.filter(k => !(k in en))).toEqual([]);
  expect(Object.keys(en).filter(k => !keys.includes(k))).toEqual([]);
});
it('代換的名稱和原文一致，譯文不含中文', () => {
  const names = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(m => m[0]).sort();
  for (const [k, v] of Object.entries(en)) { expect(names(v), k).toEqual(names(k)); expect(v, k).not.toMatch(han); }
});
it('英文時，大項、取得方式、內建配方都沒有中文', () => {
  setLang('en');
  for (const p of pools) for (const t of ['p', 's', 'x'] as const) for (const g of groups(p, t)) {
    expect(groupName(g, true), g.key).toMatch(/^[^\p{Script=Han}]{2,}$/u);
    for (const m of g.mods) { expect(howToGet(m)).not.toMatch(han); expect(rivals(p, m).all.join()).not.toMatch(han); }
  }
  for (const r of recipes) {
    const p = pool(r.pool);
    expect([recipeName(r, pools), tr(r.target), tr(r.notes), ...r.goals!.map(g => tr(g.name)), ...r.mods.map(m => noteText(p.mods.find(x => x.id === m.id)!, m.note)), ...advise(r, p)].join()).not.toMatch(han);
  }
  expect(prompt(pool('ring')) + modList(pool('boots-int'))).not.toMatch(han);
  expect(validate('{', pools).errors[0]).toMatch(/^Not valid JSON/);
});
it('中文介面的取得方式和精髓名稱都是中文', () => {
  for (const m of pools.flatMap(p => p.mods)) for (const x of [...(m.from ? [m.from] : []), ...m.tiers.flatMap(t => t.e ?? [])]) {
    expect(shortFrom(x), m.id).not.toMatch(/[A-Za-z]/);
    setLang('en'); expect(shortFrom(x), m.id).not.toMatch(han); setLang('zh-Hant');
  }
});
it('切換語言後名稱跟著變，自己取的名字不變', () => {
  const g = groups(pool('ring'), 's').find(x => x.zh === '元素抗性')!;
  expect(groupName(g)).toBe('元素抗性');
  setLang('en');
  expect(groupName(g)).toBe('Elemental resistances');
  expect(recipeName({ name: '我的戒指', pool: 'ring' }, pools)).toBe('我的戒指');
  expect([matchLang('zh-TW'), matchLang('en-US'), matchLang('ja'), getLang()]).toEqual(['zh-Hant', 'en', 'en', 'en']);
});
