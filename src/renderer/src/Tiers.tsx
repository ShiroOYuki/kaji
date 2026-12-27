import type { ReactNode } from 'react';
import { fill, listing, percent, shortFrom, modText, SOURCE_TAG, tierOdds, tr, type Context, type ModDef, type Pool, type SourceKind } from '../../core';

export const SourceTag = ({ src }: { src: SourceKind }) => <i className={`src ${src}`}>{tr(SOURCE_TAG[src])}</i>;

/** 一條詞綴的全部階級：物等、數值、機率。物等不足的也列出來 */
export function TierTable({ pool, mod: m, ctx, action, min }: { pool: Pool; mod: ModDef; ctx: Context; action?(tier: number): ReactNode; min?: number | undefined }) {
  const odds = tierOdds(pool, m, ctx), own = ctx.present?.find(p => p.id === m.id), on = own?.tier ? [own.tier] : own?.tiers ?? [];
  const known = odds.some(o => o.chance != null);
  // 混合詞綴有好幾段數值，寫出全文才看得出哪個是哪個
  const wordy = m.zh.includes(' / ');
  const total = odds.reduce((s, o) => s + (o.chance ?? 0), 0);
  return <table className="tiers">
    <thead><tr><th>{tr('階級')}</th><th>{tr('物等')}</th><th>{tr('數值')}</th><th>{tr('機率')}</th>{action && <th />}</tr></thead>
    <tbody>{m.tiers.map((t, i) => <tr key={i} className={[!odds[i]!.reachable && 'low', on.includes(i + 1) && 'on', min === i + 1 && 'min'].filter(Boolean).join(' ')}>
      <td>T{i + 1}</td><td>{t.l}</td>
      <td>{wordy ? fill(modText(m), t.v) : t.v.join(tr(' 至 ')) || tr('固定')}{t.e && <small>{m.src === 'alloy' ? '' : tr('精髓：')}{listing(t.e.map(shortFrom))}</small>}</td>
      <td>{!odds[i]!.reachable ? t.l > ctx.ilvl ? tr('裝等不足') : tr('此基底敲不出') : odds[i]!.chance == null ? '－' : (m.we ? tr('約 ') : '') + percent(odds[i]!.chance!)}</td>
      {action && <td>{action(i + 1)}</td>}
    </tr>)}</tbody>
    <tfoot><tr><td colSpan={action ? 5 : 4}>{m.t === 'x' ? tr('汙染附魔沒有機率資料') : m.src ? tr('特殊取得，沒有機率資料') : !known ? tr('沒有權重資料，機率未知') : tr('全部階級合計 {total}', { total: (m.we ? tr('約 ') : '') + percent(total) })}</td></tr></tfoot>
  </table>;
}
