import { useEffect, useMemo, useRef, useState } from 'react';
import { fits, goalText, poolName, sentence, tr, grouped, judge, pickRecipe, recommends, rows, SIDE, tierName, type Context, type GoalState, type GroupRow, type ParsedItem, type Side, type Verdict } from '../../core';
import { baseName, poolById, recipeTitle, useAppState, useItem, useStored } from './data';
import { AllMods } from './AllMods';
import { Icon } from './Icon';
import { GroupLine, Slots } from './OverlayList';
import { SettingsBody } from './Settings';

export function Overlay() {
  const state = useAppState();
  const item = useItem();
  const [chosen, setChosen] = useStored<Record<string, string>>('overlay.recipe', {});
  const [view, setView] = useStored<{ page: 'best' | 'all' }>('overlay.view', { page: 'best' });
  // 展開的大項和階級表，預設都收合
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  const [settings, setSettings] = useState(false);
  const inSettings = useRef(false);
  inSettings.current = settings;
  // 換了物品或關掉浮窗，下次就回到詞綴
  useEffect(() => setSettings(false), [item]);
  useEffect(() => {
    const hidden = () => { if (document.hidden) setSettings(false); };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key !== 'Escape' || document.querySelector('select:open')) return; if (inSettings.current) setSettings(false); else void window.kaji.hideOverlay(); };
    // 點完就把焦點還給遊戲，不用再點一下才能按 Ctrl+C。配方選單要等選好才還；detail 是 0 代表用鍵盤按的，不還。設定頁要能打字和錄按鍵，離開才還
    const click = (e: MouseEvent) => { if (e.detail && !inSettings.current && !(e.target as Element).closest('select')) void window.kaji.releaseFocus(); };
    const change = () => { if (!inSettings.current) void window.kaji.releaseFocus(); };
    addEventListener('keydown', esc);
    addEventListener('click', click);
    addEventListener('change', change);
    return () => { removeEventListener('keydown', esc); removeEventListener('click', click); removeEventListener('change', change); };
  }, []);

  useEffect(() => setOpen(new Set()), [state?.settings.expandGroups]);
  const key = `${item?.pool}|${item?.base ?? ''}`;
  const pool = poolById(item?.pool ?? '');
  const base = item?.base ?? '';
  const options = useMemo(() => state?.recipes.filter(r => fits(r, pool.id, base)) ?? [], [state, pool, base]);
  const recipe = options.find(r => r.id === chosen[key]) ?? options.find(r => r.id === pickRecipe(options, pool.id, base, id => state!.mine.includes(id), state!.settings.defaults[pool.id]));

  const pin = state?.settings.pinned ?? false;
  const actions = <div className="acts">
    {state?.settings.autoHide && <button type="button" className={pin ? 'pin on' : 'pin'} aria-pressed={pin} title={pin ? tr('取消釘選，點浮窗以外的地方就會關閉') : tr('釘選後，點擊不會關閉浮窗')} onClick={() => void window.kaji.saveSettings({ pinned: !pin })}><Icon name="pin" />{pin ? tr('已釘選') : tr('釘選')}</button>}
    <button type="button" onClick={() => void window.kaji.showMain()}>{tr('主視窗')}</button>
    <button type="button" className={state?.update.status === 'new' ? 'dot' : ''} aria-label={tr('設定')} title={state?.update.status === 'new' ? tr('設定（有新版）') : tr('設定')} onClick={() => setSettings(true)}><Icon name="gear" /></button>
    <button type="button" aria-label={tr('關閉浮窗')} title={tr('關閉（Esc）')} onClick={() => void window.kaji.hideOverlay()}><Icon name="close" /></button>
  </div>;

  if (settings && state) return <div className="overlay" style={{ zoom: state.settings.scale, height: `${100 / state.settings.scale}vh` }}>
    <header className="drag"><div className="what"><h1>{tr('設定')}</h1></div>
      <div className="acts">
        <button type="button" onClick={() => setSettings(false)}>{tr('回到詞綴')}</button>
        <button type="button" aria-label={tr('關閉浮窗')} title={tr('關閉浮窗')} onClick={() => void window.kaji.hideOverlay()}><Icon name="close" /></button>
      </div>
    </header>
    <SettingsBody state={state} inOverlay openDialog={kind => { if (kind === 'import' || kind === 'backup') void window.kaji.showDialog(kind); }} />
  </div>;

  if (!item || !state) return <div className="overlay">
    <header className="drag"><h1>Kaji</h1>{actions}</header>
    <p className="empty">{tr('在遊戲裡指著裝備按 {key}，這裡會列出該敲的詞綴。', { key: state?.settings.hotkey ?? 'Ctrl+C' })}</p>
  </div>;

  if (!item.pool) return <div className="overlay">
    <header className="drag"><div className="what"><h1>{item.typeLine ?? item.name ?? tr('認不出的物品')}</h1><p>{item.className ?? tr('沒有讀到類別')}</p></div>{actions}</header>
    <div className="empty unknown">
      <h2>{item.rarity === 'unique' ? tr('傳奇裝備不能敲詞綴') : tr('不支援或認不出這件物品')}</h2>
      <p>{tr('讀到的類別：')}{item.className ?? tr('沒有')}<br />{tr('讀到的基底：')}{item.typeLine ?? tr('沒有')}</p>
      {item.rarity !== 'unique' && <p>{tr('目前支援武器、防具、副手和飾品。如果這是其中一種，就是 Kaji 漏收了。')}</p>}
    </div>
  </div>;

  const ilvl = item.ilvl ?? 100;
  const baseDef = pool.bases.find(b => b.en === base);
  const verdict = judge(pool, recipe, item);
  const ctx: Context = { ilvl, base, present: item.mods };
  const { autoHide, pinned, top, hiddenSources, expandGroups, scale } = state.settings;
  const mine = (t: Side) => item.mods.filter(m => m.side === t);
  const owned = (g: GroupRow) => g.rows.some(r => r.present);
  const list = (t: Side) => grouped(pool, t, rows(pool, t, recipe, ctx)).filter(g => {
    // 已敲到的一律列出，配方沒排的也列；其餘的，整項都不可能再出現就不列
    if (owned(g)) return true;
    const src = g.rows.every(r => r.mod.src && hiddenSources.includes(r.mod.src));
    return !src && !!g.rank && !g.rows.every(r => r.conflict);
  });
  // 前幾項依原本的名次算；隱藏的取得方式不占名額
  const visible = (t: Side) => { const skip = hiddenSources.length ? grouped(pool, t, rows(pool, t, recipe, { ilvl, base })).filter(g => g.rank && g.group.special && hiddenSources.includes(g.group.special)).map(g => g.rank!) : []; return list(t).filter(g => owned(g) || g.rank! - skip.filter(n => n < g.rank!).length <= top); };
  // 階級表一次只開一張，大項可以同時展開好幾個
  const toggle = (k: string) => {
    const next = new Set([...open].filter(x => x === k || x.startsWith('group:') || k.startsWith('group:')));
    if (!next.delete(k)) next.add(k);
    setOpen(next);
  };
  // 預設展開時，open 記的是被收合的大項
  const isOpen = (k: string) => open.has(k) !== (expandGroups && k.startsWith('group:'));
  const shared = { pool, ctx, isOpen, toggle };
  const sides: Side[] = item.mods.some(m => m.side === 'x') ? ['p', 's', 'x'] : ['p', 's'];
  const count = (t: 'p' | 's') => {
    const n = mine(t).length, free = verdict.free?.[t];
    return free == null ? tr('讀到 {n} 條', { n }) : free ? tr('剩 {free} 格{magic}', { free, magic: item.rarity === 'magic' ? tr('（魔法）') : '' }) : tr('已滿');
  };

  return <div className="overlay" style={{ zoom: scale, height: `${100 / scale}vh` }}>
    <header className="drag">
      <div className="what">
        <h1>{baseName(baseDef) || poolName(pool)}</h1>
        <p>{poolName(pool)}・{item.ilvl ? tr('物等 {ilvl}', { ilvl: item.ilvl }) : tr('物等未知')}{!item.base && item.typeLine && tr('・沒收錄的基底：{name}', { name: item.typeLine })}</p>
      </div>
      <select aria-label={tr('配方')} value={recipe?.id ?? ''} onChange={e => setChosen({ ...chosen, [key]: e.target.value })}>
        {!recipe && <option value="">{tr('沒有配方')}</option>}
        {options.map(r => <option key={r.id} value={r.id}>{recipeTitle(r)}</option>)}
      </select>
      {actions}
    </header>
    <VerdictLine v={verdict} item={item} hotkey={state.settings.hotkey} />
    {recipe && recipe.minIlvl > ilvl && <p className="warn bar">{tr('物等 {ilvl}，這份配方建議 {min} 以上', { ilvl, min: recipe.minIlvl })}</p>}
    {view.page === 'all' ? <AllMods {...shared} hidden={hiddenSources} /> : <div className="cols">
      {sides.map(t => {
        const filled = t !== 'x' && verdict.free?.[t] === 0, items = visible(t);
        return <section key={t} className={t}>
          <h2>{tr(SIDE[t])}{t !== 'x' && <small>{count(t)}</small>}</h2>
          <Slots {...shared} mods={mine(t)} empty={t === 'x' ? 0 : verdict.free?.[t] ?? 0} recipe={recipe} />
          {t !== 'x' && <>
            <h3><span>{filled ? item.rarity === 'magic' ? tr('升成稀有才有空格') : tr('已滿，要先移除一條') : tr('接下來找')}</span>{!filled && <small>{t === 'p' ? tr('下一條前綴是它的機率，或取得方式') : tr('下一條後綴是它的機率，或取得方式')}</small>}</h3>
            <ol className="list">{items.map(g => <GroupLine key={g.group.key} {...shared} g={g} filled={filled} wanted={g.rows.some(r => recommends(verdict, r))} />)}</ol>
          </>}
        </section>;
      })}
    </div>}
    <footer>
      <p>{recipe?.stop.length ? <><b>{tr('停手點')}</b>　{recipe.stop.join(tr('；'))}</> : !autoHide ? tr('自動關閉已在設定裡關掉') : pinned ? tr('已釘選，點擊不會關閉；按 Esc 或背包鍵才關') : tr('點浮窗以外的地方會關閉')}</p>
      <div className="switch" role="group" aria-label={tr('浮窗內容')}>
        {([['best', 'star', tr('推薦')], ['all', 'list', tr('全部詞綴')]] as const).map(([page, icon, label]) => <button key={page} type="button" aria-pressed={view.page === page} aria-label={label} title={label} onClick={() => setView({ page })}><Icon name={icon} /></button>)}
      </div>
    </footer>
  </div>;
}

/** 頂部的一行結論 */
function VerdictLine({ v, item, hotkey }: { v: Verdict; item: ParsedItem; hotkey: string }) {
  const left = v.goals.filter(g => g.missing), met = v.goals.filter(g => !g.missing);
  const names = (list: GoalState[], n: (g: GoalState) => number) => list.map(g => goalText(g.goal, n(g))).join(tr('、'));
  const lacks = tr('還缺{names}', { names: names(left, g => g.missing) }), has = met.length ? tr('{names}已達標', { names: names(met, g => g.goal.n) }) : '';
  const weak = left.flatMap(g => g.weak.map(w => tr('{name}只有 {tier}', { name: tr(g.goal.name), tier: tierName(w) || tr('不明階級') }))).join(tr('，'));
  const fullSide = (['p', 's'] as const).filter(t => v.free?.[t] === 0), openSide = (['p', 's'] as const).filter(t => v.free?.[t]);
  // 只剩一側有空格時直接講要敲哪一側；魔法裝備升成稀有還會多格子
  const where = item.rarity !== 'magic' && fullSide.length === 1 && openSide.length === 1 ? openSide[0]! : '';
  const line: Record<Verdict['state'], [string, string, string]> = {
    done: [tr('可以停手'), tr('，') + tr('{names}都有了', { names: names(met, g => g.goal.n) }), v.free ? tr('前綴剩 {p} 格，後綴剩 {s} 格', { p: v.free.p, s: v.free.s }) : ''],
    go: [where ? tr(where === 'p' ? '繼續敲前綴' : '繼續敲後綴') : tr('繼續敲'), tr('，') + lacks, sentence([weak, has, where && tr(where === 'p' ? '後綴已滿' : '前綴已滿')])],
    stuck: [weak ? tr('有詞綴要換掉') : tr('要先移除詞綴'), tr('，') + lacks, sentence([weak || tr('剩下的空格放不下'), has])],
    unsure: ['', item.mods.length ? tr('讀到 {n} 條詞綴，剩幾格不確定', { n: item.mods.length }) : tr('分不出有哪些詞綴'), hotkey === 'Ctrl+C' ? tr('快捷鍵改成 Ctrl+Alt+C 就能算出來') : tr('改按 {key} 就能算出來', { key: hotkey })],
    none: ['', item.mods.length ? tr('已有 {n} 條詞綴', { n: item.mods.length }) : tr('還沒有詞綴'), tr('這份配方還沒設停手目標，可以在主視窗加上')],
    locked: [tr('已汙染，不能再敲'), v.goals.length ? left.length ? tr('，') + lacks : tr('，') + tr('目標都有了') : '', ''],
  };
  const [head, rest, sub] = line[v.state];
  return <p className={`verdict is-${v.state}`} role="status">{head && <b>{head}</b>}{rest}{sub && <span>{sub}</span>}</p>;
}
