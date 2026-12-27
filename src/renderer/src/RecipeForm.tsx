import type { FocusEvent } from 'react';
import { groupName, groups, SIDE, SOURCE_TAG, tr, type Goal, type Pool, type Recipe } from '../../core';
import { baseName, recipeTitle } from './data';

const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean);

export function RecipeForm({ recipe: r, pool, change, remove }: { recipe: Recipe; pool: Pool; change(fn: (r: Recipe) => void): void; remove(): void }) {
  // 離開欄位才存，避免每個字都寫檔
  const commit = (fn: (r: Recipe, v: string) => void) => (e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const v = e.target.value.trim();
    if (v !== e.target.defaultValue.trim()) change(x => fn(x, v));
  };
  return <div className="form">
    <label>{tr('名稱')}<input defaultValue={recipeTitle(r)} maxLength={80} onBlur={commit((x, v) => { x.name = v || tr('未命名配方'); })} /></label>
    <label>{tr('賣給誰／適用流派')}<input defaultValue={tr(r.target)} maxLength={120} onBlur={commit((x, v) => { x.target = v; })} /></label>
    <label>{tr('最低物品等級')}<input type="number" min={1} max={100} defaultValue={r.minIlvl} onBlur={commit((x, v) => { x.minIlvl = Math.min(100, Math.max(1, Math.round(Number(v)) || 1)); })} /></label>
    <div className="bases">
      <span>{tr('適用基底（都不選代表全部）')}</span>
      <details><summary>{r.bases.length ? r.bases.map(b => baseName(pool.bases.find(x => x.en === b))).join(tr('、')) : tr('全部基底')}</summary>
        <div className="checks">{pool.bases.map(b => <label key={b.en}><input type="checkbox" defaultChecked={r.bases.includes(b.en)} onChange={e => change(x => { x.bases = e.target.checked ? [...x.bases, b.en] : x.bases.filter(n => n !== b.en); })} />{baseName(b)}</label>)}</div>
      </details>
    </div>
    <GoalEditor recipe={r} pool={pool} change={change} />
    <label className="wide">{tr('停手點（一行一條）')}<textarea rows={3} defaultValue={r.stop.join('\n')} placeholder={tr('例如：三個必要都有 T2 以上就上架')} onBlur={commit((x, v) => { x.stop = lines(v); })} /></label>
    <label className="wide">{tr('備註')}<textarea rows={2} defaultValue={tr(r.notes)} maxLength={1000} onBlur={commit((x, v) => { x.notes = v; })} /></label>
    <div className="wide"><button type="button" onClick={remove}>{tr('刪除這份配方')}</button></div>
  </div>;
}

/** 停手目標：每個目標是「從勾選的大項裡任選 n 條」 */
function GoalEditor({ recipe, pool, change }: { recipe: Recipe; pool: Pool; change(fn: (r: Recipe) => void): void }) {
  const goals = recipe.goals ?? [];
  const edit = (i: number, fn: (g: Goal) => void) => change(r => { const g = structuredClone(goals[i]!); fn(g); r.goals = goals.map((x, k) => (k === i ? g : x)); });
  const used = new Set(recipe.mods.filter(m => m.priority !== 'avoid').map(m => m.id));
  // 配方有排的，加上目前已經勾選的
  const options = (['p', 's'] as const).flatMap(t => groups(pool, t).map(g => ({ t, g }))).filter(({ g }) => g.mods.some(m => used.has(m.id) || goals.some(x => x.mods.includes(m.id))));
  const add = (first: (typeof options)[number]) => change(r => { r.goals = [...goals, { name: groupName(first.g, true).slice(0, 20), n: 1, mods: first.g.mods.map(m => m.id) }]; });
  const free = options.find(({ g }) => !goals.some(x => g.mods.some(m => x.mods.includes(m.id))));
  return <fieldset className="wide goals">
    <legend>{tr('停手目標（全部達成，浮窗就會說可以停手）')}</legend>
    {goals.map((g, i) => <div key={i} className="goalrow">
      <input aria-label={tr('目標 {i} 的名稱', { i: i + 1 })} defaultValue={tr(g.name)} maxLength={20} onBlur={e => { const v = e.target.value.trim(); if (v && v !== tr(g.name)) edit(i, x => { x.name = v; }); }} />
      <select aria-label={tr('目標 {i} 要幾條', { i: i + 1 })} value={g.n} onChange={e => edit(i, x => { x.n = Number(e.target.value); })}>{[1, 2, 3].filter(n => n === g.n || n <= g.mods.length).map(n => <option key={n} value={n}>{tr('{n} 條', { n })}</option>)}</select>
      <details><summary>{options.filter(o => o.g.mods.some(m => g.mods.includes(m.id))).map(o => groupName(o.g, true)).join(tr('、'))}</summary>
        <div className="checks">{options.map(({ t, g: o }) => {
          const ids = o.mods.map(m => m.id), on = ids.some(id => g.mods.includes(id)), last = on && g.mods.every(id => ids.includes(id));
          return <label key={t + o.key}><input type="checkbox" checked={on} disabled={last} onChange={() => edit(i, x => { x.mods = on ? x.mods.filter(id => !ids.includes(id)) : [...x.mods, ...ids]; x.n = Math.min(x.n, x.mods.length); })} />{tr('{side}：{name}', { side: tr(SIDE[t]), name: groupName(o, true) })}{o.special && tr('（{odds}）', { odds: tr(SOURCE_TAG[o.special]) })}</label>;
        })}</div>
      </details>
      <button type="button" aria-label={tr('移除目標：{name}', { name: tr(g.name) })} onClick={() => change(r => { r.goals = goals.filter((_, k) => k !== i); })}>{tr('移除')}</button>
    </div>)}
    <button type="button" disabled={!free || goals.length >= 8} onClick={() => free && add(free)}>{tr('新增目標')}</button>
    <small>{tr('階級要求沿用各詞綴的「設為最低」。')}</small>
  </fieldset>;
}
