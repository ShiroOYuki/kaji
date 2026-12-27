// 浮窗的完整詞綴頁：依取得方式分區，每條寫出最高能出的數值、階數、物等和機率。點詞綴展開階級表。
import { fill, modText, percent, rows, sections, shortFrom, SIDE, SOURCE, tierName, tr, type ModDef, type Row, type Section, type SourceKind } from '../../core';
import { useStored } from './data';
import { Icon } from './Icon';
import { Detail, off, type Shared } from './OverlayList';
import { SourceTag } from './Tiers';

export function AllMods({ hidden, ...s }: Shared & { hidden: SourceKind[] }) {
  const [closed, setClosed] = useStored<Record<string, boolean>>('overlay.closed', {});
  const row = new Map((['p', 's', 'x'] as const).flatMap(t => rows(s.pool, t, undefined, s.ctx)).map(r => [r.mod.id, r]));
  const owned = (x: Section) => Object.values(x.sides).flat(2).some(m => row.get(m.id)!.present);
  return <div className="all">
    {sections(s.pool).filter(x => !x.src || !hidden.includes(x.src) || owned(x)).map(x => {
      // 各種符文共用收合狀態，換裝備類別也一樣
      const id = x.src ?? 'base', shut = !!closed[id], one = x.sides.x;
      const column = (list: ModDef[][], label?: string) => <section>
        <h3><span>{label}</span><small><i>{tr('階數')}</i><i>{tr('物等')}</i>{!x.src && <i className="wide">{tr('機率')}</i>}</small></h3>
        {list.length ? <ul className="list">{list.map(c => c.length > 1
          ? <li key={c[0]!.id} className="clash"><p>{tr('互斥')}</p><ul>{c.map(m => <Item key={m.id} {...s} row={row.get(m.id)!} />)}</ul></li>
          : <Item key={c[0]!.id} {...s} row={row.get(c[0]!.id)!} />)}</ul> : <p className="none">{tr('沒有')}</p>}
      </section>;
      return <div key={x.key} className="zone">
        <h2><button type="button" aria-expanded={!shut} onClick={() => setClosed({ ...closed, [id]: !shut })}>
          <Icon name="chevron" />{x.from ? shortFrom(x.from) : x.src ? tr(SOURCE[x.src]) : tr('基礎')}{x.src && <SourceTag src={x.src} />}<small>{tr('{n} 條', { n: Object.values(x.sides).flat(2).length })}</small>
        </button></h2>
        {!shut && <div className="pair">{one
          ? <>{column(one.slice(0, Math.ceil(one.length / 2)), tr('不占前後綴'))}{column(one.slice(Math.ceil(one.length / 2)))}</>
          : (['p', 's'] as const).map(t => <div key={t}>{column(x.sides[t] ?? [], tr(SIDE[t]))}</div>)}</div>}
      </div>;
    })}
  </div>;
}

function Item({ row: r, ...s }: Shared & { row: Row }) {
  const key = 'mod:' + r.mod.id, open = s.isOpen(key), tiers = r.mod.tiers, tier = tiers[r.best < 0 ? tiers.length - 1 : r.best]!;
  const chance = r.present ? (tierName(r.present) || tr('已有')) : r.conflict ? tr('互斥') : r.blocked || r.best < 0 ? tr('敲不出') : r.mod.src ? '' : r.chance == null ? '－' : (r.mod.we ? tr('約 ') : '') + percent(r.chance);
  return <li className={['line', r.present && 'have', !r.present && off(r) && 'off'].filter(Boolean).join(' ')}>
    <button type="button" className="linerow" aria-expanded={open} onClick={() => s.toggle(key)}>
      <b>{fill(modText(r.mod), tier.v)}</b>
      <em><span>{tiers.length}</span><span>{tier.l}</span>{(!r.mod.src || chance) && <span className="wide">{chance}</span>}</em>
    </button>
    {open && <Detail {...s} mod={r.mod} row={r} />}
  </li>;
}
