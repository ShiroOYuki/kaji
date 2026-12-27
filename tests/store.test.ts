import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Store } from '../src/main/store';
import { pools, recipes } from './data';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'kaji-store-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const open = () => new Store(dir, pools, recipes);
const mine = { ...recipes[0]!, id: 'from-agent', name: 'Agent 配方' };

it('Agent 送來的配方要收下才生效', () => {
  open().addPending([mine], 'test-agent');
  const store = open();
  expect(store.state([]).pending).toMatchObject([{ from: 'test-agent', recipes: [{ id: 'from-agent' }] }]);
  expect(store.state([]).mine).toEqual([]);
  store.resolvePending(store.pending()[0]!.key, true);
  expect(store.state([])).toMatchObject({ mine: ['from-agent'], pending: [] });
  expect(open().state([]).mine).toEqual(['from-agent']);
});
it('不要的配方直接丟掉', () => {
  const store = open();
  store.addPending([mine], '');
  store.resolvePending(store.pending()[0]!.key, false);
  expect(store.state([])).toMatchObject({ mine: [], pending: [] });
});
it('壞檔和指到別處的 key 都不處理', () => {
  const store = open();
  writeFileSync(join(store.inboxDir, 'bad.json'), '{');
  store.resolvePending('..\\settings.json', true);
  expect(store.pending()).toEqual([]);
  expect(readdirSync(store.inboxDir)).toEqual(['bad.json']);
});
it('舊版存的配方沿用內建目標', () => {
  const { goals, ...old } = recipes[0]!;
  open().saveRecipes({ format: 'kaji-recipe', version: 1, recipes: [old] });
  expect(open().state([]).recipes.find(r => r.id === old.id)!.goals).toEqual(goals);
});

it('設定只收合理的值，其餘維持原樣', () => {
  const store = open();
  store.patchSettings({ language: 'en', position: 'cursor', scale: 1.2, top: 5, hiddenSources: ['rune'], defaults: { ring: 'top-ring' } });
  store.patchSettings({ language: 'xx', position: 'left', scale: 9, top: 0, hiddenSources: ['rune', 'nope'], defaults: { ring: 3 } } as never);
  expect(open().settings).toMatchObject({ language: 'en', position: 'cursor', scale: 1.2, top: 5, hiddenSources: ['rune'], defaults: {} });
});
it('語言跟著系統，也可以指定', () => {
  const at = (locale: string) => new Store(dir, pools, recipes, locale, '9.9.9');
  expect(at('en-US').state([])).toMatchObject({ lang: 'en', version: '9.9.9' });
  const store = at('en-US');
  store.patchSettings({ language: 'zh-Hant' });
  expect(store.lang).toBe('zh-Hant');
  expect(at('zh-TW').lang).toBe('zh-Hant');
});
