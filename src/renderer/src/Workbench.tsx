import { useEffect, useMemo, useRef, useState } from 'react';
import { fits, getLang, goalText, modText, poolName, tr, grouped, groups, newId, pickRecipe, PRIORITY, ranked, rows, SIDE, today, type ItemMod, type Recipe, type Side } from '../../core';
import { baseName, byCategory, poolById, recipeTitle, useAppState, useItem, useStored } from './data';
import { Dialog, type DialogKind } from './Dialogs';
import { EditGroup, type RowActions } from './ModRow';
import { RecipeForm } from './RecipeForm';
import { DownloadButton, SettingsPage } from './Settings';

export function Workbench() {
  const state = useAppState();
  const item = useItem();
  const [view, setView] = useStored('main.view', { pool: 'wand', base: 'Dueling Wand', ilvl: 82, recipe: '', only: false, extra: true });
  const [present, setPresent] = useState<ItemMod[]>([]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [settings, setSettings] = useState(false);
  useEffect(() => window.kaji.onDialog(setDialog), []);
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const form = useRef<HTMLDetailsElement>(null);

  const pool = poolById(view.pool);
  const all = state?.recipes ?? [];
  const isMine = (id: string) => state?.mine.includes(id) ?? false;
  const recipe = all.find(r => r.id === view.recipe && r.pool === pool.id);
  const pick = (p: string, b: string) => pickRecipe(all, p, b, isMine, state?.settings.defaults[p]);

  const go = (p: string, base: string, more: Partial<typeof view> = {}, mods: ItemMod[] = []) => {
    if (p !== view.pool) setOpen(new Set());
    setPresent(mods);
    setView({ ...view, pool: p, base, recipe: pick(p, base), ...more });
  };

  // 遊戲裡複製了新物品就跟著切換
  useEffect(() => {
    if (item?.pool && state) go(item.pool, item.base ?? '', { ilvl: item.ilvl ?? view.ilvl }, item.mods);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在物品改變或首次載入完成時套用
  }, [item, state !== null]);
  // 第一次啟動還沒選過配方
  useEffect(() => { if (state && !view.recipe) setView({ ...view, recipe: pick(view.pool, view.base) }); }, [state !== null]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 8000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const save = (list: Recipe[]) => window.kaji.saveRecipes(list).catch((e: Error) => { setToast({ text: tr('沒有存成功：') + e.message }); throw e; });

  const change = (fn: (r: Recipe) => void) => {
    const r: Recipe = recipe ? structuredClone(recipe)
      : { id: newId(), name: tr('{pool} 新配方', { pool: poolName(pool) }), pool: pool.id, bases: view.base ? [view.base] : [], target: '', minIlvl: 1, updated: '', mods: [], stop: [], notes: '', sources: [] };
    fn(r);
    r.updated = today();
    void save([r]).then(() => { if (!recipe) setView({ ...view, recipe: r.id }); }, () => {});
  };

  const sideOf = (id: string) => pool.mods.find(m => m.id === id)!.t;
  const act: RowActions = {
    setPriority: (ids, p) => change(r => {
      for (const id of ids) {
        const i = r.mods.findIndex(m => m.id === id);
        if (!p) { if (i >= 0) r.mods.splice(i, 1); } else if (i >= 0) r.mods[i]!.priority = p; else r.mods.push({ id, priority: p });
      }
    }),
    setMinTier: (id, tier) => change(r => {
      const m = r.mods.find(x => x.id === id);
      if (m?.minTier === tier) delete m.minTier; else if (m) m.minTier = tier;
    }),
    setNote: (id, note) => change(r => {
      const m = r.mods.find(x => x.id === id);
      if (m && note) m.note = note; else if (m) delete m.note;
    }),
    move: (id, step) => {
      const mates = groups(pool, sideOf(id)).find(g => g.mods.some(m => m.id === id))!.mods.map(m => m.id);
      if (!recipe || recipe.mods.filter(m => mates.includes(m.id)).length < 2) { act.moveGroup(id, step); return; }
      change(r => {
        const i = r.mods.findIndex(m => m.id === id), me = r.mods[i]!;
        for (let j = i + step; j >= 0 && j < r.mods.length; j += step) {
          const other = r.mods[j]!;
          if (mates.includes(other.id) && other.priority === me.priority) { r.mods[i] = other; r.mods[j] = me; break; }
        }
      });
    },
    moveGroup: (id, step) => {
      const list = grouped(pool, sideOf(id), rows(pool, sideOf(id), recipe, { ilvl: view.ilvl, base: view.base })).filter(g => g.priority);
      const i = list.findIndex(g => g.rows.some(x => x.mod.id === id)), me = list[i], other = list[i + step];
      if (!me || !other || me.priority !== other.priority) return;
      change(r => {
        const has = (g: typeof me) => (m: { id: string }) => g.rows.some(x => x.mod.id === m.id);
        const mine = r.mods.filter(has(me)), rest = r.mods.filter(m => !has(me)(m));
        const at = step < 0 ? rest.findIndex(has(other)) : rest.findLastIndex(has(other)) + 1;
        r.mods = [...rest.slice(0, at), ...mine, ...rest.slice(at)];
      });
    },
  };

  const remove = () => {
    if (!recipe) return;
    const old = recipe;
    void window.kaji.deleteRecipe(old.id).then(() => {
      // 改過的內建配方刪除後會回到內建版本，繼續停在同一份
      setToast({ text: tr('已刪除「{name}」{builtin}', { name: recipeTitle(old), builtin: isMine(old.id) ? '' : tr('（內建）') }), undo: () => void save([old]).then(() => setView({ ...view, recipe: old.id }), () => {}) });
    });
  };

  const lists = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ((view.extra ? ['p', 's', 'x'] : ['p', 's']) as Side[]).map(t => ({
      t, groups: grouped(pool, t, rows(pool, t, recipe, { ilvl: view.ilvl, base: view.base, present })
        .filter(r => (r.present || !r.mod.src || !state?.settings.hiddenSources.includes(r.mod.src)) && (view.extra || !r.mod.src || r.entry || r.present) && (!view.only || r.entry) && (!q || `${r.mod.zh} ${r.mod.en}`.toLowerCase().includes(q)))),
    }));
  }, [pool, recipe, view, present, query, state]);

  if (!state) return <p className="empty">{tr('載入中')}</p>;

  const windows = <>
    {dialog && <Dialog kind={dialog} pool={pool} recipe={recipe} state={state} close={() => setDialog(null)} save={save}
      onImported={r => { setPresent([]); setSettings(false); setView({ ...view, pool: r.pool, base: r.bases[0] ?? '', recipe: r.id }); }} notify={text => setToast({ text })} />}
    {toast && <div className="toast" role="status"><span>{toast.text}</span>{toast.undo && <button type="button" onClick={() => { toast.undo!(); setToast(null); }}>{tr('復原')}</button>}</div>}
  </>;
  if (settings) return <><SettingsPage state={state} close={() => setSettings(false)} openDialog={setDialog} />{windows}</>;

  const options = all.filter(r => r.pool === pool.id)
    .sort((a, b) => Number(fits(b, pool.id, view.base)) - Number(fits(a, pool.id, view.base)) || a.name.localeCompare(b.name, 'zh-Hant'));
  const short = recipe && ranked(recipe, pool);

  return <>
    <header className="band"><div className="in">
      <div className="top">
        <h1>{tr('Kaji 做裝速查')}</h1>
        <div className="acts">
          <button type="button" onClick={() => setDialog('item')}>{tr('貼上物品')}</button>
          <button type="button" onClick={() => setSettings(true)}>{tr('設定')}</button>
        </div>
      </div>
      <div className="pick">
        <label>{tr('裝備類別')}<select value={pool.id} onChange={e => go(e.target.value, '')}>
          {byCategory.map(([c, list]) => <optgroup key={c} label={tr(c)}>{list!.map(p => <option key={p.id} value={p.id}>{poolName(p)}</option>)}</optgroup>)}
        </select></label>
        <label>{tr('基底')}<select value={view.base} onChange={e => go(pool.id, e.target.value)}>
          <option value="">{tr('不限基底')}</option>
          {pool.bases.map(b => <option key={b.en} value={b.en}>{baseName(b)}{getLang() === 'zh-Hant' && ' ' + b.en}{b.l ? tr('（{odds}）', { odds: b.l }) : ''}</option>)}
        </select></label>
        <label>{tr('物品等級')}<input key={view.ilvl} type="number" min={1} max={100} defaultValue={view.ilvl} onChange={e => { const v = e.target.valueAsNumber; if (v >= 10 && v <= 100) setView({ ...view, ilvl: Math.round(v) }); }} onBlur={e => { const v = e.target.valueAsNumber; if (v >= 1 && v <= 100) setView({ ...view, ilvl: Math.round(v) }); else e.target.value = String(view.ilvl); }} /></label>
      </div>
    </div></header>

    {state.update.status === 'new' && <p className="bar news" role="status"><span>{tr('Kaji {version} 出了，你用的是 {now}', { version: state.update.version, now: state.version })}</span><DownloadButton update={state.update} /></p>}
    {state.problems.map(p => <p key={p} className="warn bar" role="alert">{p}</p>)}

    {state.pending.map(p => <section key={p.key} className="inbox" aria-label={tr('Agent 送來的配方')}><div className="in">
      <h2>{p.from ? tr('{from} 送來 {n} 份配方', { from: p.from, n: p.recipes.length }) : tr('Agent 送來 {n} 份配方', { n: p.recipes.length })}</h2>
      {p.recipes.map(r => <details key={r.id}><summary>{tr('{name}（{pool}，{n} 條詞綴）', { name: recipeTitle(r), pool: poolName(poolById(r.pool)), n: r.mods.length })}{isMine(r.id) && <b className="warn">{tr('會覆蓋你現有的同一份配方')}</b>}</summary>
        {r.target && <p>{tr('賣給')}　{tr(r.target)}</p>}
        {!!r.goals?.length && <p>{tr('停手目標')}　{r.goals.map(g => goalText(g)).join(tr('、'))}</p>}
        {(['must', 'good', 'ok', 'avoid'] as const).map(k => { const list = r.mods.filter(m => m.priority === k); return list.length > 0 && <p key={k}>{tr(PRIORITY[k])}　{list.map(m => modText(poolById(r.pool).mods.find(d => d.id === m.id)!) + (m.minTier ? tr('（T{tier} 以上）', { tier: m.minTier }) : '')).join(tr('、'))}</p>; })}
        {r.stop.length > 0 && <p>{tr('停手點')}　{r.stop.join(tr('；'))}</p>}
        {r.notes && <p>{tr(r.notes)}</p>}
      </details>)}
      <div className="row">
        <button type="button" className="go" onClick={() => void window.kaji.resolvePending(p.key, true).then(() => {
          const r = p.recipes[0]!;
          setPresent([]);
          setView({ ...view, pool: r.pool, base: r.bases[0] ?? '', recipe: r.id });
          setToast({ text: tr('已加入 {n} 份配方', { n: p.recipes.length }) });
        }, (e: Error) => setToast({ text: tr('沒有加入：') + e.message }))}>{tr('加入')}</button>
        <button type="button" onClick={() => void window.kaji.resolvePending(p.key, false)}>{tr('不要')}</button>
      </div>
    </div></section>)}

    <section className="rec"><div className="in">
      <div className="row">
        <label>{tr('配方')}<select value={recipe?.id ?? ''} onChange={e => {
          const r = all.find(x => x.id === e.target.value);
          setView({ ...view, recipe: e.target.value, base: r && !fits(r, pool.id, view.base) ? r.bases[0] ?? '' : view.base });
        }}>
          <option value="">{tr('不套用配方')}</option>
          {options.map(r => <option key={r.id} value={r.id}>{recipeTitle(r)}{isMine(r.id) ? '' : tr('（內建）')}{fits(r, pool.id, view.base) ? '' : tr('（其他基底）')}</option>)}
        </select></label>
        <button type="button" onClick={() => {
          const r: Recipe = { id: newId(), name: tr('{pool} 新配方', { pool: poolName(pool) }), pool: pool.id, bases: view.base ? [view.base] : [], target: '', minIlvl: 1, updated: today(), mods: [], stop: [], notes: '', sources: [] };
          void save([r]).then(() => { setView({ ...view, recipe: r.id }); if (form.current) form.current.open = true; }, () => {});
        }}>{tr('新增')}</button>
        <button type="button" onClick={() => setDialog('import')}>{tr('匯入 JSON')}</button>
        <button type="button" onClick={() => setDialog('export')}>{tr('匯出 JSON')}</button>
        <button type="button" onClick={() => setDialog('ai')}>{tr('給 AI 的說明')}</button>
      </div>
      {!recipe ? <p className="info">{tr('把任一詞綴設成「必要」，就會自動建立新配方。')}</p> : <div className="info">
        {recipe.target && <p><b>{tr('賣給')}</b>　{tr(recipe.target)}</p>}
        {recipe.minIlvl > view.ilvl && <p className="warn">{tr('物等 {ilvl}，這份配方建議 {min} 以上', { ilvl: view.ilvl, min: recipe.minIlvl })}</p>}
        {!fits(recipe, pool.id, view.base) && <p className="warn">{tr('這份配方寫給')} {recipe.bases.map(b => baseName(pool.bases.find(x => x.en === b))).join(tr('、'))}</p>}
        {short && (short.p.short > 0 || short.s.short > 0) && <p className="warn">{tr('前後綴各要排到前 10 大項：')}{(['p', 's'] as const).filter(k => short[k].short).map(k => tr('{side}還差 {short} 項', { side: tr(SIDE[k]), short: short[k].short })).join(tr('，'))}</p>}
        <p><b>{tr('停手目標')}</b>　{recipe.goals?.length ? recipe.goals.map(g => goalText(g)).join(tr('、')) : tr('還沒設，在下方「編輯配方資料」加上後，浮窗會告訴你能不能停手')}</p>
        <p><b>{tr('停手點')}</b>　{recipe.stop.length ? recipe.stop.join(tr('；')) : tr('還沒填，查過價格後在下方補上')}</p>
        {recipe.notes && <p>{tr(recipe.notes)}</p>}
        {recipe.sources.some(u => URL.canParse(u) && u.startsWith('https://')) && <p>{tr('來源')}　{recipe.sources.filter(u => URL.canParse(u) && u.startsWith('https://')).map(u => <button key={u} type="button" className="link" title={u} onClick={() => void window.kaji.openExternal(u)}>{new URL(u).host}</button>)}</p>}
      </div>}
      {recipe && <details className="edit" ref={form}><summary>{tr('編輯配方資料')}</summary><RecipeForm key={recipe.id + JSON.stringify(recipe)} recipe={recipe} pool={pool} change={change} remove={remove} /></details>}
    </div></section>

    <div className="in tools">
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={tr('搜尋詞綴，中英文都可以')} aria-label={tr('搜尋詞綴')} />
      <label><input type="checkbox" checked={view.only} onChange={e => setView({ ...view, only: e.target.checked })} />{tr('只看配方內')}</label>
      <label><input type="checkbox" checked={view.extra} onChange={e => setView({ ...view, extra: e.target.checked })} />{tr('含特殊來源（褻瀆、精髓、鮮血標記、符文、汙染等）')}</label>
      {present.length > 0 && <button type="button" onClick={() => setPresent([])}>{tr('清除已敲到的標記（{n}）', { n: present.length })}</button>}
    </div>
    <details className="in legend"><summary>{tr('怎麼看這張表')}</summary><dl>
      <dt>{tr('百分比')}</dt><dd>{tr('敲出一條前綴（或後綴）時，剛好是這條的機率。依目前的物等和基底計算，並扣掉已經在物品上和被它互斥的詞綴。')}</dd>
      <dt>{tr('約')}</dt><dd>{tr('權重是推估的。')}</dd>
      <dt>{tr('大項')}</dt><dd>{tr('相似或互斥的詞綴併在一起，只占一個名次。點標題展開。沒標互斥的都能並存。')}</dd>
      <dt>{tr('互斥，只能擇一')}</dt><dd>{tr('整個大項在同一件上只會有其中一條。')}</dd>
      <dt>{tr('特殊取得')}</dt><dd>{tr('鮮血標記、褻瀆、精髓、符文這類一般通貨敲不出來的詞綴。不和一般詞綴併在一起，但一起排名，名稱旁邊標明取得方式。沒有機率資料。')}</dd>
      <dt>{tr('互斥')}</dt><dd>{tr('標在單條詞綴旁邊時，下方會寫出不能和哪些並存。')}</dd>
    </dl></details>

    <main className="in cols">
      {lists.map(({ t, groups: list }) => <section key={t} className={t}>
        <h2>{tr(SIDE[t])}<small>{t === 'x' ? tr('不占前後綴') : tr('最多 3 條')}</small></h2>
        <ol>{list.map(g => <EditGroup key={g.group.key} g={g} pool={pool} ctx={{ ilvl: view.ilvl, base: view.base, present }} act={act} open={open} forceOpen={query.trim() !== ''} onToggle={key => {
          const next = new Set(open);
          if (!next.delete(key)) next.add(key);
          setOpen(next);
        }} />)}</ol>
        {!list.length && <p className="empty">{tr('沒有符合的詞綴')}</p>}
      </section>)}
    </main>

    <footer className="about"><div className="in">
      <p>{tr('機率依社群整理的權重估算，只供參考。內建排序依 1.0 攻略與 poe.ninja 的公開總表判斷，不是詞綴使用率統計。插槽裡的符文、靈魂核心、魔偶不算詞綴，沒有收錄。標「英」的詞綴還沒有中文。')}</p>
      <p lang="en">This product isn&apos;t affiliated with or endorsed by Grinding Gear Games in any way.</p>
    </div></footer>

    {windows}
  </>;
}
