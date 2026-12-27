import { fill, getLang, groupName, HOW, howToGet, KIND, modText, noteText, shortFrom, percent, PRIORITY, falls, tierName, tr, type Context, type GroupRow, type Pool, type Priority, type Row } from '../../core';
import { Icon } from './Icon';
import { SourceTag, TierTable } from './Tiers';

const about = (r: Row) => (r.mod.we ? tr('約 ') : '');
const bestTier = (r: Row) => r.mod.tiers[r.best < 0 ? r.mod.tiers.length - 1 : r.best]!;

const MAX_RIVALS = 2;
/** 物品上已經有它或它的互斥對象時，畫面另有說明 */
const versusNames = (r: Row) => (r.present || r.conflict ? [] : r.rivals.inline);

function remarks(r: Row, child?: boolean): string {
  const min = r.entry?.minTier;
  const goal = r.goalChance ? tr('（{odds}）', { odds: about(r) + percent(r.goalChance) }) : '';
  const limit = r.conflict ? child ? tr('已有同類，敲不到') : tr('和已有的「{name}」互斥，敲不到', { name: modText(r.conflict).replace(/#/g, 'X') }) : r.blocked ? tr('此基底敲不出')
    : r.best < 0 ? tr('物等要 {l}', { l: bestTier(r).l })
    : r.tooLow ? tr('物等不足，出不了 T{min}', { min: min! })
    : min ? (min === 1 ? tr('只要 T1') : tr('至少 T{min}', { min })) + goal : '';
  // 符文和奉獻寶珠的物品名稱已經在組名裡
  const how = r.mod.from && r.mod.src !== 'rune' && r.mod.src !== 'sacrifice' ? shortFrom(r.mod.from) : '';
  const names = versusNames(r);
  const versus = names.length ? tr('不能和{names}{more}並存', { names: names.slice(0, MAX_RIVALS).map(n => tr('「{n}」', { n })).join(''), more: names.length > MAX_RIVALS ? tr('等 {n} 項', { n: names.length }) : '' }) : '';
  // 單獨一列時沒有大項標題可寫取得方式
  const tip = !child && !how && r.mod.src ? tr(HOW[r.mod.src] ?? '') : '';
  return [noteText(r.mod, r.entry?.note), how || tip, limit, versus].filter(Boolean).join('　');
}

function Odds({ row: r }: { row: Row }) {
  if (r.present) {
    const short = r.entry?.minTier && falls(r.present, r.entry.minTier);
    return <div className={`odds on${short ? ' short' : ''}`}><b>{tierName(r.present) || tr('已有')}</b><span>{short ? tr('階級不足') : tr('已敲到')}</span></div>;
  }
  if (r.blocked || r.conflict || r.best < 0) return <div className="odds"><b>－</b></div>;
  // 特殊取得的沒有權重，不寫機率
  if (r.mod.src) return <div className="odds"><span>{tr('T{tier}・物等 {l}', { tier: r.best + 1, l: bestTier(r).l })}</span></div>;
  return <div className="odds"><b>{r.chance == null ? tr('？') : about(r) + percent(r.chance)}</b><span>{tr('T{tier}・物等 {l}', { tier: r.best + 1, l: bestTier(r).l })}</span></div>;
}

const rowClass = (r: Row) => ['mod', r.entry?.priority ?? 'none', (r.blocked || r.conflict || r.best < 0) && 'off', r.present && 'has'].filter(Boolean).join(' ');

/** 細項的取得方式寫在大項標題，不逐條重複 */
function Text({ row: r, child }: { row: Row; child?: boolean }) {
  const sub = remarks(r, child), src = !child && r.mod.t !== 'x' ? r.mod.src : undefined;
  return <>
    {/* 已敲到的顯示實際數值，不顯示範圍 */}
    <b data-own={r.present ? '' : undefined}>{r.present ? r.present.text.replace(/\([\d.]+-[\d.]+\)/g, '') : fill(modText(r.mod), bestTier(r).v)}</b>
    {src && <SourceTag src={src} />}
    {versusNames(r).length > 0 && <i className="exclusive">{tr('互斥')}</i>}
    {r.mod.nt && getLang() === 'zh-Hant' && <i>{tr('英')}</i>}
    {sub && <span>{sub}</span>}
  </>;
}

// --- 大項
const PREVIEW = 4;
const lead = (g: GroupRow) => g.rows.filter(r => r.entry && r.entry.priority !== 'avoid');
const off = (r: Row) => r.blocked || !!r.conflict || r.best < 0;

/** 收合時列出配方有排的成員，沒排就列前幾條 */
function summary(g: GroupRow): string {
  const ranked = lead(g), list = (ranked.length ? ranked : g.rows).filter(r => !r.present && !r.conflict);
  if (!list.length) return g.rows.some(r => r.present) ? tr('已經有了，其他的不能再出現') : tr('共 {n} 條，和已有的詞綴互斥', { n: g.rows.length });
  const shown = list.slice(0, PREVIEW).map(r => fill(modText(r.mod), bestTier(r).v));
  return shown.join(tr('、')) + (g.rows.length > shown.length ? tr('，共 {n} 條', { n: g.rows.length }) : '');
}
/** 展開時細項就在下面，標題不重複列摘要和備註 */
function GroupText({ g, open }: { g: GroupRow; open: boolean }) {
  const notes = [...new Set(lead(g).map(r => noteText(r.mod, r.entry!.note)))];
  return <>
    <b>{groupName(g.group)}</b><Icon name="chevron" />
    {g.group.special && <SourceTag src={g.group.special} />}
    {/* 部分互斥的展開後標在那幾條旁邊，收合時才需要提示 */}
    {KIND[g.group.kind] && !(open && g.group.kind === 'mixed') && <i className="exclusive">{tr(KIND[g.group.kind])}</i>}
    {g.group.special && HOW[g.group.special] && <span>{tr(HOW[g.group.special]!)}</span>}
    {!open && <span>{summary(g)}</span>}
    {!open && notes.length === 1 && notes[0] && <span>{notes[0]}</span>}
  </>;
}
function GroupOdds({ g }: { g: GroupRow }) {
  if (g.group.special) return <span />;
  if (g.rows.every(r => off(r) || r.present)) return <div className="odds"><b>－</b></div>;
  const about = g.rows.some(r => r.chance != null && r.mod.we) ? tr('約 ') : '';
  return <div className="odds"><b>{g.chance == null ? tr('？') : about + percent(g.chance)}</b><span>{g.chance == null ? tr('沒有權重') : tr('合計')}</span></div>;
}
const alone = (g: GroupRow) => g.group.mods.length === 1;
const groupClass = (g: GroupRow) => ['mod group', g.priority ?? 'none', g.rows.every(r => off(r) || r.present) && 'off'].filter(Boolean).join(' ');

export interface RowActions {
  setPriority(ids: string[], p: Priority | ''): void;
  setMinTier(id: string, tier: number): void;
  setNote(id: string, note: string): void;
  /** 大項內有其他成員時在大項內移動，否則整個大項一起移動 */
  move(id: string, step: 1 | -1): void;
  moveGroup(id: string, step: 1 | -1): void;
}

function Detail({ row: r, pool, ctx, act }: { row: Row; pool: Pool; ctx: Context; act: RowActions }) {
  const { mod: m, entry } = r;
  return <div className="detail">
    {entry && <div className="move">
      <button type="button" onClick={() => act.move(m.id, -1)}>{tr('上移')}</button>
      <button type="button" onClick={() => act.move(m.id, 1)}>{tr('下移')}</button>
      <input key={entry.note ?? ''} defaultValue={entry.note ?? ''} maxLength={120} placeholder={tr('這條詞綴的備註')} aria-label={tr('備註')} onBlur={e => { if (e.target.value.trim() !== (entry.note ?? '')) act.setNote(m.id, e.target.value.trim()); }} />
    </div>}
    <p>{(getLang() === 'zh-Hant' ? m.en : m.zh).replace(/#/g, 'X')}</p>
    {m.src && <p><b>{tr('取得')}</b>　{howToGet(m)}</p>}
    {r.rivals.all.length > 0 && <p><b>{tr('不能同時有')}</b>　{r.rivals.all.join(tr('、'))}</p>}
    {r.present && !m.src && <p>{tr('機率是移除這條之後再敲到的機率')}</p>}
    <TierTable pool={pool} mod={m} ctx={ctx} {...(entry && { min: entry.minTier, action: (tier: number) => <button type="button" onClick={() => act.setMinTier(m.id, tier)}>{entry.minTier === tier ? tr('取消最低') : tr('設為最低')}</button> })} />
  </div>;
}

/** 主視窗用：可排優先度、展開各階 */
export function EditRow({ row: r, pool, ctx, open, onToggle, act, child = false }: { row: Row; pool: Pool; ctx: Context; open: boolean; onToggle(): void; act: RowActions; child?: boolean }) {
  return <li className={rowClass(r) + (child ? ' child' : '')}>
    <span className="no">{child ? '' : r.rank}</span>
    <select className="pri" value={r.entry?.priority ?? ''} aria-label={tr('優先度：{name}', { name: modText(r.mod) })} onChange={e => act.setPriority([r.mod.id], e.target.value as Priority | '')}>
      <option value="">{tr('未排')}</option>
      {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
    </select>
    <button type="button" className="text" aria-expanded={open} onClick={onToggle}><Text row={r} child={child} /></button>
    <Odds row={r} />
    {open && <Detail row={r} pool={pool} ctx={ctx} act={act} />}
  </li>;
}


/** 主視窗用：大項標題列，可以整項設定優先度 */
export function EditGroup({ g, pool, ctx, open, forceOpen, onToggle, act }: { g: GroupRow; pool: Pool; ctx: Context; open: ReadonlySet<string>; forceOpen: boolean; onToggle(id: string): void; act: RowActions }) {
  if (alone(g)) {
    const r = g.rows[0]!;
    return <EditRow row={r} pool={pool} ctx={ctx} act={act} open={open.has(r.mod.id)} onToggle={() => onToggle(r.mod.id)} />;
  }
  const key = `group:${g.rows[0]!.mod.t}${g.group.key}`;
  const expanded = forceOpen || open.has(key);
  // 整項設定時，已排的一起改；都還沒排就排入一般詞綴，沒有一般詞綴才排特殊來源
  const inRecipe = g.rows.filter(r => r.entry), regular = g.rows.filter(r => !r.mod.src);
  const ids = (inRecipe.length ? inRecipe : regular.length ? regular : g.rows).map(r => r.mod.id);
  return <>
    <li className={groupClass(g)}>
      <span className="no">{g.rank}</span>
      <select className="pri" value={g.priority ?? ''} aria-label={tr('整項優先度：{name}', { name: groupName(g.group) })} onChange={e => act.setPriority(ids, e.target.value as Priority | '')}>
        <option value="">{tr('未排')}</option>
        {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}
      </select>
      <div className="head">
        <button type="button" className="text" aria-expanded={expanded} onClick={() => onToggle(key)}><GroupText g={g} open={expanded} /></button>
        {inRecipe.length > 0 && <span className="move">
          <button type="button" title={tr('整項上移')} aria-label={tr('整項上移：{name}', { name: groupName(g.group) })} onClick={() => act.moveGroup(inRecipe[0]!.mod.id, -1)}><Icon name="up" /></button>
          <button type="button" title={tr('整項下移')} aria-label={tr('整項下移：{name}', { name: groupName(g.group) })} onClick={() => act.moveGroup(inRecipe[0]!.mod.id, 1)}><Icon name="down" /></button>
        </span>}
      </div>
      <GroupOdds g={g} />
    </li>
    {(expanded ? g.rows : g.rows.filter(r => r.present)).map(r => <EditRow key={r.mod.id} row={r} pool={pool} ctx={ctx} act={act} child open={open.has(r.mod.id)} onToggle={() => onToggle(r.mod.id)} />)}
  </>;
}
