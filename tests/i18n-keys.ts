import { readdirSync, readFileSync } from 'node:fs';
import { groups, HOW, KIND, PRIORITY, SIDE, SOURCE, SOURCE_TAG } from '../src/core';
import { pools, recipes } from './data';

const han = /\p{Script=Han}/u;
const root = new URL('../src/', import.meta.url);
/** 程式裡 tr('…') 的原文，包含三元運算裡的 */
export function codeKeys(): string[] {
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(f => /\.tsx?$/.test(f) && !/lang[\\/]/.test(f));
  return files.flatMap(f => [...readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8').matchAll(/\btr\((?:[^()]*? \? )?'((?:[^'\\]|\\.)*)'(?: : '((?:[^'\\]|\\.)*)')?/g)].flatMap(m => [m[1]!, m[2]].filter(x => x != null).map(x => x!.replace(/\\n/g, '\n').replace(/\\'/g, "'"))));
}
/** 資料和常數裡會顯示的中文 */
export function dataKeys(): string[] {
  return [
    ...[SIDE, PRIORITY, KIND, SOURCE, SOURCE_TAG, HOW].flatMap(o => Object.values(o)),
    '一般', '快捷鍵', '浮窗', '清單', '配方與備份', 'Agent 連線', '關於', ...pools.map(p => p.cat),
    ...pools.flatMap(p => (['p', 's', 'x'] as const).flatMap(t => groups(p, t))).filter(g => g.en == null).map(g => g.zh),
    ...pools.flatMap(p => p.mods).filter(m => m.from && !/[A-Za-z]/.test(m.from) || m.src === 'otherworldly').map(m => m.from ?? ''),
    ...recipes.flatMap(r => [...(r.name.startsWith('通用優先：') ? [] : [r.name]), r.target, r.notes, ...(r.goals ?? []).map(g => g.name), ...r.mods.flatMap(m => (m.note ?? '').split(/[，；]/).map(x => x.trim()))]),
  ];
}
export const allKeys = () => [...new Set([...codeKeys(), ...dataKeys()])].filter(k => han.test(k) || /[，、；「（：？]/.test(k));
