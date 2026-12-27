// 浮窗的清單：上方是已有的詞綴與空格，下方一大項一行；點任何一條詞綴會展開階級表。
import { falls, fill, tierName, groupName, modText, tr, howToGet, noteText, percent, type Context, type GroupRow, type ItemMod, type ModDef, type Pool, type Recipe, type Row } from '../../core';
import { Icon } from './Icon';
import { SourceTag, TierTable } from './Tiers';

export interface Shared { pool: Pool; ctx: Context; isOpen(key: string): boolean; toggle(key: string): void }

const clean = (text: string) => text.replace(/\([\d.]+-[\d.]+\)/g, '');
const plain = (zh: string) => zh.replace(/#/g, 'X');

/** 展開的內容：取得方式、配方要求、互斥，再加階級表 */
export function Detail({ pool, ctx, mod, row, recipe }: { pool: Pool; ctx: Context; mod: ModDef; row?: Row; recipe?: Recipe }) {
  const entry = row?.entry ?? recipe?.mods.find(m => m.id === mod.id);
  const on = ctx.present?.some(p => p.id === mod.id);
  const lines = [
    mod.src && tr('取得：{how}', { how: howToGet(mod) }),
    entry?.minTier && tr('配方要 T{tier} 以上', { tier: entry.minTier }),
    row?.conflict && tr('和已有的「{name}」互斥，移除後才敲得到', { name: plain(modText(row.conflict)) }),
    row?.blocked && tr('這個基底敲不出這條'),
    !row?.conflict && row?.rivals.inline.length && tr('不能和{names}{more}並存', { names: row.rivals.inline.map(n => tr('「{n}」', { n })).join(''), more: '' }),
    on && !mod.src && tr('機率是移除這條之後再敲到的機率'),
    entry && noteText(mod, entry.note),
  ].filter(Boolean);
  return <div className="detail">
    {lines.map(l => <p key={l as string}>{l}</p>)}
    <TierTable pool={pool} mod={mod} ctx={ctx} />
  </div>;
}

export function Slots({ mods, empty, recipe, ...s }: Shared & { mods: ItemMod[]; empty: number; recipe: Recipe | undefined }) {
  return <ol className="slots">
    {mods.map((m, i) => {
      const def = s.pool.mods.find(x => x.id === m.id), key = 'slot:' + m.id;
      const min = recipe?.mods.find(x => x.id === m.id)?.minTier, weak = !!min && falls(m, min);
      if (!def) return <li key={i} className="slot got"><div className="slotrow"><b data-own="">{clean(m.text)}</b><span className="unlisted">{tr('清單裡沒有這條')}</span></div></li>;
      return <li key={i} className={weak ? 'slot got weak' : 'slot got'}>
        <button type="button" className="slotrow" aria-expanded={s.isOpen(key)} onClick={() => s.toggle(key)}>
          <b data-own="">{clean(m.text)}</b><span>{tierName(m) || tr('已有')}</span>
        </button>
        {s.isOpen(key) && <Detail {...s} mod={def} {...(recipe && { recipe })} />}
      </li>;
    })}
    {Array.from({ length: empty }, (_, i) => <li key={'e' + i} className="slot"><div className="slotrow"><span>{tr('空位')}</span></div></li>)}
  </ol>;
}

export const off = (r: Row) => r.blocked || !!r.conflict || r.best < 0;

/** 右欄：機率，或特殊取得的方式。side 已滿時一般詞綴敲不進去，不寫機率 */
function Right({ rows, chance, filled }: { rows: Row[]; chance: number | null; filled: boolean }) {
  const src = rows[0]!.mod.src;
  if (src && rows[0]!.mod.t !== 'x') return <SourceTag src={src} />;
  const why = rows.every(r => r.conflict) ? tr('互斥') : rows.every(r => r.blocked || r.conflict) ? tr('敲不出') : rows.every(off) ? tr('物等 {l}', { l: Math.min(...rows.map(r => r.mod.tiers.at(-1)!.l)) }) : '';
  if (why || filled || src) return <small>{why}</small>;
  return <>{chance == null ? <small>{tr('機率未知')}</small> : (rows.some(r => r.mod.we) ? tr('約 ') : '') + percent(chance)}</>;
}

/** 已敲到的標記；大項收合時也看得到裡面敲到哪幾階 */
function Own({ rows }: { rows: Row[] }) {
  const on = rows.filter(r => r.present);
  if (!on.length) return null;
  const tiers = on.map(r => tierName(r.present!)).filter(Boolean).join(tr('、'));
  return <i className={on.some(r => r.entry?.minTier && falls(r.present!, r.entry.minTier)) ? 'own weak' : 'own'}>{tiers ? tr('已有 {tier}', { tier: tiers }) : tr('已有')}</i>;
}

function ModLine({ row: r, name, rank, child, wanted, filled, ...s }: Shared & { row: Row; name?: string; rank?: number | undefined; child?: boolean; wanted?: boolean; filled: boolean }) {
  const key = 'mod:' + r.mod.id, open = s.isOpen(key);
  const tier = r.mod.tiers[r.best < 0 ? r.mod.tiers.length - 1 : r.best]!;
  return <li className={['line', child && 'kid', wanted && 'goal', r.present ? 'have' : off(r) && 'off', r.entry?.priority === 'avoid' && 'avoid'].filter(Boolean).join(' ')}>
    <button type="button" className="linerow" aria-expanded={open} onClick={() => s.toggle(key)}>
      <span className="n">{rank}</span>
      <span className="name">{/* 單獨成項的只寫名稱，數值在階級表；大項的細項要靠全文分辨 */}<b>{name ?? fill(modText(r.mod), tier.v)}</b><Own rows={[r]} />{wanted && <i className="need">{tr('推薦')}</i>}</span>
      <em>{!r.present && <Right rows={[r]} chance={r.chance} filled={filled} />}</em>
    </button>
    {open && <Detail {...s} mod={r.mod} row={r} />}
  </li>;
}
export function GroupLine({ g, wanted, filled, ...s }: Shared & { g: GroupRow; wanted: boolean; filled: boolean }) {
  const left = g.rows.filter(r => !r.present);
  if (g.group.mods.length === 1) return <ModLine {...s} row={g.rows[0]!} name={groupName(g.group, true)} rank={g.rank} wanted={wanted} filled={filled} />;
  const key = `group:${g.rows[0]!.mod.t}${g.group.key}`, open = s.isOpen(key);
  return <>
    <li className={['line', wanted && 'goal', left.length < g.rows.length ? 'have' : left.every(off) && 'off', g.priority === 'avoid' && 'avoid'].filter(Boolean).join(' ')}>
      <button type="button" className="linerow" aria-expanded={open} onClick={() => s.toggle(key)}>
        <span className="n">{g.rank}</span>
        <span className="name"><b>{groupName(g.group, true)}</b><Icon name="chevron" />{g.group.kind === 'exclusive' && <small>{tr('擇一')}</small>}<Own rows={g.rows} />{wanted && <i className="need">{tr('推薦')}</i>}</span>
        <em>{left.length > 0 && <Right rows={left} chance={g.chance} filled={filled} />}</em>
      </button>
    </li>
    {open && g.rows.map(r => <ModLine key={r.mod.id} {...s} row={r} child filled={filled} />)}
  </>;
}
