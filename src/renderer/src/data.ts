import { useEffect, useState } from 'react';
import modsJson from '../../../data/mods.json';
import { recipeName, setLang, tr, type ParsedItem, type Pool, type Recipe } from '../../core';
import type { AppState } from '../../shared';

export const pools = modsJson as unknown as Pool[];
export const byCategory = Object.entries(Object.groupBy(pools, p => p.cat));
export const poolById = (id: string): Pool => pools.find(p => p.id === id) ?? pools[0]!;
export { baseName } from '../../core';
export const recipeTitle = (r: Pick<Recipe, 'name' | 'pool'>) => recipeName(r, pools);

export function useAppState(): AppState | null {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => {
    const apply = (s: AppState) => { setLang(s.lang); document.documentElement.lang = s.lang; document.title = tr('Kaji 做裝速查'); setState(s); };
    const off = window.kaji.onState(apply);
    void window.kaji.getState().then(apply);
    return off;
  }, []);
  return state;
}

export function useItem(): ParsedItem | null {
  const [item, setItem] = useState<ParsedItem | null>(null);
  useEffect(() => {
    const off = window.kaji.onItem(setItem);
    void window.kaji.getItem().then(i => i && setItem(i));
    return off;
  }, []);
  return item;
}

/** 記在這台電腦上的畫面狀態，例如上次選的類別。 */
export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try { return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? '{}') as T }; } catch { return initial; }
  });
  useEffect(() => localStorage.setItem(key, JSON.stringify(value)), [key, value]);
  return [value, setValue];
}
