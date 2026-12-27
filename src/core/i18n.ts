// 介面語言。以繁體中文原文當鍵值，其他語言各放一份對照表；查不到就顯示原文。
// 要加新語言：在 lang/ 新增對照表、加進 TABLES 和 LANGUAGES 即可。tests/i18n.test.ts 會檢查有沒有漏翻。
import en from './lang/en';
import type { BaseDef, ModDef, Pool, Recipe } from './types';

export const LANGUAGES = { 'zh-Hant': '繁體中文', en: 'English' } as const;
export type Lang = keyof typeof LANGUAGES;
const TABLES: Partial<Record<Lang, Record<string, string>>> = { en };

let lang: Lang = 'zh-Hant';
export const setLang = (l: Lang) => { lang = l; };
export const getLang = () => lang;
/** 系統語言對應的介面語言 */
export const matchLang = (locale: string): Lang => (/^zh/i.test(locale) ? 'zh-Hant' : 'en');

/** 翻譯；{名稱} 會換成 params 裡的值 */
export function tr(zh: string, params?: Record<string, string | number>): string {
  const text = TABLES[lang]?.[zh] ?? zh;
  return params ? text.replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all)) : text;
}
export const listing = (items: string[]) => items.join(tr('、'));
export const sentence = (items: (string | false | undefined | null | 0)[]) => items.filter(Boolean).join(tr('，'));

// --- 資料的名稱
const zhName = () => lang === 'zh-Hant';
export const poolName = (p: Pool) => (zhName() ? p.zh : p.en);
export const baseName = (b: BaseDef | undefined) => (b ? (zhName() ? b.zh ?? b.en : b.en) : '');
/** 詞綴原文，數字是 # */
export const modText = (m: ModDef) => (zhName() ? m.zh : m.en);
/** 取得方式的物品名稱，資料裡是「中文 English、中文 English」 */
export const itemNames = (from: string) => (zhName() ? from : tr(from) !== from ? tr(from) : from.split('、').map(x => x.replace(/^[^A-Za-z]+/, '') || x).join(', '));
/** 清單用的短寫法：中文介面不附英文 */
export const shortFrom = (from: string) => (zhName() ? from.replace(/(?<=\p{Script=Han}) [A-Za-z' ]+(?=、|$)/gu, '') : itemNames(from));
/** 內建配方的名稱會翻譯，自己取的名字維持原樣 */
export const recipeName = (r: Pick<Recipe, 'name' | 'pool'>, pools: Pool[]) => {
  const pool = pools.find(p => p.id === r.pool);
  return pool && r.name === '通用優先：' + pool.zh ? tr('通用優先：{pool}', { pool: poolName(pool) }) : tr(r.name);
};
