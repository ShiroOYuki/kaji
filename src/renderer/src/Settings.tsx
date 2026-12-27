// 設定頁：左側分類，右側內容。改了就存，不用按儲存。
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { LANGUAGES, poolName, SOURCE, SOURCE_TAG, tr, type Lang, type SourceKind } from '../../core';
import { DEFAULTS, UPDATE_REPO, type AppState, type Settings, type UpdateState } from '../../shared';
import privacyEn from '../../../docs/legal/privacy.en.md?raw';
import privacyZh from '../../../docs/legal/privacy.zh-Hant.md?raw';
import termsEn from '../../../docs/legal/terms.en.md?raw';
import termsZh from '../../../docs/legal/terms.zh-Hant.md?raw';
import { byCategory, poolById, pools, recipeTitle, useStored } from './data';
import type { DialogKind } from './Dialogs';
import { Icon } from './Icon';
import { SourceTag } from './Tiers';

const SECTIONS = { general: '一般', keys: '快捷鍵', overlay: '浮窗', list: '清單', recipes: '配方與備份', agent: 'Agent 連線', about: '關於' } as const;
type Section = keyof typeof SECTIONS;
interface BodyProps { state: AppState; openDialog(kind: DialogKind): void; /** 顯示在浮窗裡 */ inOverlay?: boolean }
interface Part { s: Settings; state: AppState; set(patch: Partial<Settings>): void }

/** 主視窗的設定頁；浮窗有自己的標題列，只用 SettingsBody */
export function SettingsPage({ close, ...body }: BodyProps & { close(): void }) {
  return <>
    <header className="band"><div className="in top">
      <h1>{tr('設定')}</h1>
      <div className="acts"><button type="button" onClick={close}>{tr('回到配方')}</button></div>
    </div></header>
    <SettingsBody {...body} />
  </>;
}

export function SettingsBody({ state, openDialog, inOverlay = false }: BodyProps) {
  const page = useRef<HTMLDivElement>(null);
  const [view, setView] = useStored<{ section: Section }>('settings.view', { section: 'general' });
  const [doc, setDoc] = useState<'privacy' | 'terms' | null>(null);
  const part: Part = { s: state.settings, state, set: patch => void window.kaji.saveSettings(patch) };
  useEffect(() => { page.current?.scrollTo(0, 0); scrollTo(0, 0); }, [doc, view.section]);
  const current = view.section in SECTIONS ? view.section : 'general';
  const body: Record<Section, ReactNode> = {
    general: <General {...part} />, keys: <Keys {...part} />, overlay: <OverlayPart {...part} />, list: <List {...part} />,
    recipes: <Recipes {...part} openDialog={openDialog} inOverlay={inOverlay} />, agent: <Agent {...part} />, about: <About {...part} open={setDoc} />,
  };
  return <div ref={page} className="in settings-page">
      <nav aria-label={tr('設定分類')}>{(Object.keys(SECTIONS) as Section[]).map(k => <button key={k} type="button" aria-current={k === current ? 'page' : undefined} onClick={() => { setDoc(null); setView({ section: k }); }}>{tr(SECTIONS[k])}</button>)}</nav>
      <main>{doc && current === 'about' ? <Legal kind={doc} lang={state.lang} back={() => setDoc(null)} /> : <><h2>{tr(SECTIONS[current])}</h2><div className="settings">{body[current]}</div></>}</main>
    </div>;
}

const Check = ({ on, change, children }: { on: boolean; change(v: boolean): void; children: ReactNode }) => <label className="check"><input type="checkbox" checked={on} onChange={e => change(e.target.checked)} />{children}</label>;

function General({ s, set }: Part) {
  return <>
    <label>{tr('介面語言')}<select value={s.language} onChange={e => set({ language: e.target.value as Settings['language'] })}>
      <option value="auto">{tr('跟著系統')}</option>
      {(Object.keys(LANGUAGES) as Lang[]).map(l => <option key={l} value={l}>{LANGUAGES[l]}</option>)}
    </select><small>{tr('只影響 Kaji 的畫面。中文版和英文版遊戲複製的裝備文字都能讀，會自動分辨。')}</small></label>
    <Check on={s.launchAtLogin} change={v => set({ launchAtLogin: v })}>{tr('開機時在背景啟動')}</Check>
    <p>{tr('遊戲請設成「視窗化全螢幕」，浮窗才會顯示在遊戲上面。關閉主視窗後 Kaji 會留在系統匣。')}</p>
  </>;
}

const NAMED: Record<string, string> = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
function accelerator(e: KeyboardEvent, bare = false): string | null {
  const mods = bare ? [] : [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  // 用 code 取實體鍵，才不受輸入法和 Shift 影響
  const key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : /^F\d{1,2}$/.test(e.code) ? e.code : NAMED[e.key];
  if (!key || (!bare && !mods.length && !/^F\d/.test(key))) return null;
  return [...mods, key].join('+');
}
/** 和別的功能重複就不存，留著原本的按鍵 */
function KeyField({ label, value, onChange, bare, others, children }: { label: string; value: string; onChange(v: string): void; bare?: boolean; others: [string, string][]; children?: ReactNode }) {
  const [clash, setClash] = useState('');
  const press = (e: KeyboardEvent) => {
    if (e.key === 'Tab' || e.key === 'Escape') return;
    e.preventDefault();
    const a = accelerator(e, bare), taken = others.find(([, k]) => k === a);
    if (!a) return;
    setClash(taken ? tr('{key} 已經用在「{name}」，請換一組', { key: a, name: taken[0] }) : '');
    if (!taken) onChange(a);
  };
  return <label>{label}<input readOnly aria-invalid={!!clash} value={value} onKeyDown={press} onBlur={() => setClash('')} />
    {clash && <span className="warn" role="alert">{clash}</span>}{children && <small>{children}</small>}</label>;
}
function Keys({ s, state, set }: Part) {
  const [plain, detailed] = [s.copyKeys[0] ?? '', s.copyKeys[1] ?? ''];
  const all: [string, string][] = [[tr('一般複製'), plain], [tr('進階複製（分前後綴）'), detailed], [tr('顯示或隱藏浮窗'), s.hotkey], [tr('背包鍵'), s.bagKey]];
  const field = (i: number) => ({ label: all[i]![0], value: all[i]![1], others: all.filter((_, j) => j !== i) });
  return <>
    <p>{tr('點一下欄位，再按新的按鍵。')}</p>
    {state.problems.map(p => <p key={p} className="warn" role="alert">{p}</p>)}
    <div className="keys">
      <KeyField {...field(0)} onChange={k => set({ copyKeys: [k, detailed || k] })} />
      <KeyField {...field(1)} onChange={k => set({ copyKeys: [plain || k, k] })} />
      <small>{tr('遊戲本身用 Ctrl+C 和 Ctrl+Alt+C 複製。改成別的鍵時，要先在遊戲裡複製再按。')}</small>
    </div>
    <KeyField {...field(2)} onChange={k => set({ hotkey: k })}>{tr('要包含 Ctrl、Alt 或 Shift，或使用 F1 到 F12')}</KeyField>
    <KeyField {...field(3)} bare onChange={k => set({ bagKey: k })}>{tr('要和遊戲裡的設定相同，按了會關閉浮窗')}</KeyField>
    <div><button type="button" onClick={() => set({ copyKeys: DEFAULTS.copyKeys, hotkey: DEFAULTS.hotkey, bagKey: DEFAULTS.bagKey })}>{tr('恢復預設按鍵')}</button></div>
  </>;
}

/** 放開才套用：設定頁開在浮窗裡時，邊拖邊縮放會讓滑桿從游標下跑掉 */
function Scale({ value, change }: { value: number; change(n: number): void }) {
  const [n, setN] = useState(value), input = useRef<HTMLInputElement>(null), save = useRef(change);
  save.current = change;
  useEffect(() => setN(value), [value]);
  useEffect(() => {
    // React 的 onChange 是拖動中就觸發，原生的 change 才是放開
    const el = input.current!, done = () => save.current(Number(el.value));
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, []);
  return <label>{tr('文字大小 {n}%', { n })}<input ref={input} type="range" min={90} max={140} step={5} value={n} onChange={e => setN(Number(e.target.value))} /></label>;
}

function OverlayPart({ s, set }: Part) {
  return <>
    <Check on={s.autoShow} change={v => set({ autoShow: v })}>{tr('按下複製組合鍵時顯示浮窗')}</Check>
    <Check on={s.autoHide} change={v => set({ autoHide: v })}>{tr('點浮窗以外的地方、按背包鍵或 Esc 時關閉浮窗')}</Check>
    {s.autoHide && <div><Check on={s.pinned} change={v => set({ pinned: v })}>{tr('釘選：點浮窗以外的地方不關閉')}</Check><small>{tr('和浮窗上的「釘選」按鈕相同。沒釘選時，按住 Shift 或 Ctrl 點擊也不會關閉，方便連續使用通貨。')}</small></div>}
    <label>{tr('出現位置')}<select value={s.position} onChange={e => set({ position: e.target.value as Settings['position'] })}>
      <option value="fixed">{tr('固定在上次拖到的位置')}</option><option value="cursor">{tr('滑鼠旁邊')}</option>
    </select></label>
    <Scale value={Math.round(s.scale * 100)} change={n => set({ scale: n / 100 })} />
    <label>{tr('不透明度 {n}%', { n: Math.round(s.opacity * 100) })}<input type="range" min={50} max={100} value={Math.round(s.opacity * 100)} onChange={e => set({ opacity: Number(e.target.value) / 100 })} /></label>
    <div><button type="button" onClick={() => { const { autoShow, autoHide, pinned, position, scale, opacity } = DEFAULTS; set({ autoShow, autoHide, pinned, position, scale, opacity }); }}>{tr('恢復預設浮窗設定')}</button></div>
  </>;
}

function List({ s, set }: Part) {
  return <>
    <label>{tr('浮窗每側顯示幾項')}<select value={s.top} onChange={e => set({ top: Number(e.target.value) })}>{[5, 8, 10, 15, 20].map(n => <option key={n} value={n}>{tr('前 {n} 項', { n })}</option>)}</select><small>{tr('只列配方有排的。浮窗右下角切到清單，可以看全部詞綴。')}</small></label>
    <Check on={s.expandGroups} change={v => set({ expandGroups: v })}>{tr('大項預設展開')}</Check>
    <fieldset><legend>{tr('要顯示的特殊取得方式')}</legend>
      <div className="checks">{(Object.keys(SOURCE) as SourceKind[]).map(k => <label key={k}><input type="checkbox" checked={!s.hiddenSources.includes(k)} onChange={e => set({ hiddenSources: e.target.checked ? s.hiddenSources.filter(x => x !== k) : [...s.hiddenSources, k] })} />{tr(SOURCE[k])}{SOURCE_TAG[k] !== SOURCE[k] && <SourceTag src={k} />}</label>)}</div>
      <small>{tr('取消勾選後，浮窗和主視窗都不列出這類詞綴，已經在裝備上的除外。')}</small>
    </fieldset>
  </>;
}

function Recipes({ s, state, set, openDialog, inOverlay }: Part & { openDialog(kind: DialogKind): void; inOverlay: boolean }) {
  const [id, setId] = useState(pools[0]!.id);
  const options = state.recipes.filter(r => r.pool === id);
  const choose = (pool: string, recipe: string) => { const { [pool]: _, ...rest } = s.defaults; set({ defaults: recipe ? { ...rest, [pool]: recipe } : rest }); };
  const chosen = Object.entries(s.defaults).flatMap(([pool, recipe]) => { const r = state.recipes.find(x => x.id === recipe && x.pool === pool); return r ? [{ pool, r }] : []; });
  return <>
    <fieldset><legend>{tr('各類裝備的預設配方')}</legend>
      <div className="keys">
        <label>{tr('裝備類別')}<select value={id} onChange={e => setId(e.target.value)}>{byCategory.map(([c, list]) => <optgroup key={c} label={tr(c)}>{list!.map(p => <option key={p.id} value={p.id}>{poolName(p)}</option>)}</optgroup>)}</select></label>
        <label>{tr('預設配方')}<select value={s.defaults[id] ?? ''} onChange={e => choose(id, e.target.value)}><option value="">{tr('自動挑選')}</option>{options.map(r => <option key={r.id} value={r.id}>{recipeTitle(r)}</option>)}</select></label>
        <small>{tr('自動挑選會先用符合基底的配方，再用你自己的，最後用內建的。在浮窗選過配方的基底，以你選的為準。')}</small>
      </div>
      {chosen.length > 0 && <ul className="chosen">{chosen.map(({ pool, r }) => <li key={pool}><span>{tr('{side}：{name}', { side: recipePool(pool), name: recipeTitle(r) })}</span><button type="button" aria-label={tr('移除預設：{name}', { name: recipePool(pool) })} onClick={() => choose(pool, '')}><Icon name="close" /></button></li>)}</ul>}
    </fieldset>
    <fieldset><legend>{tr('匯入、匯出與備份')}</legend>
      <div className="row">
        <button type="button" onClick={() => openDialog('import')}>{tr('匯入 JSON')}</button>
        <button type="button" onClick={() => openDialog('backup')}>{tr('備份我的配方')}</button>
        <button type="button" onClick={() => void window.kaji.openRecipeFolder()}>{tr('開啟配方資料夾')}</button>
      </div>
      <small>{tr('備份檔用「匯入 JSON」就能還原。')}{inOverlay && tr('匯入和備份會在主視窗開啟。')}</small>
    </fieldset>
  </>;
}
const recipePool = (id: string) => poolName(poolById(id));

/** 讓使用者自己的 Agent 透過 MCP 讀資料、送配方進來。不管資料來源 */
function Agent({ s, set }: Part) {
  const [done, setDone] = useState('');
  const copy = async (kind: 'json' | 'claudeCode') => {
    await window.kaji.copy((await window.kaji.agentSetup())[kind]);
    setDone(kind === 'json' ? tr('已複製，貼進 Agent 的 MCP 設定檔後重新啟動它') : tr('已複製，貼到 PowerShell 執行'));
  };
  return <>
    <p>{tr('讓你自己的 Agent（例如 Claude Desktop 或 Claude Code）讀取 Kaji 的配方格式和詞綴資料，再把整理好的配方送進來。')}</p>
    <Check on={s.agentAccess} change={v => set({ agentAccess: v })}>{tr('允許 Agent 讀取配方格式、詞綴和配方，並送新配方進來')}</Check>
    {s.agentAccess && <>
      <Check on={s.agentConfirm} change={v => set({ agentConfirm: v })}>{tr('Agent 送來的配方要先由我確認')}</Check>
      <div className="row">
        <button type="button" onClick={() => void copy('json')}>{tr('複製連線設定')}</button>
        <button type="button" onClick={() => void copy('claudeCode')}>{tr('複製 Claude Code 指令')}</button>
      </div>
      <p role="status" className="msg">{done}</p>
    </>}
    <small>{tr('這個連線只提供格式和詞綴資料，不會上網，也不管你的 Agent 從哪裡查資料。請遵守來源網站的規定。')}</small>
  </>;
}

export const DownloadButton = ({ update }: { update: Extract<UpdateState, { status: 'new' }> }) => <button type="button" className="go" onClick={() => void window.kaji.openExternal(update.url)}>{tr('到 GitHub 下載')}</button>;

function Updates({ s, state: { update }, set }: Part) {
  const text = { idle: '', checking: tr('檢查中'), latest: tr('已經是最新版'), none: tr('還沒有發布過任何版本'), failed: tr('連不上 GitHub，稍後再試'), new: update.status === 'new' ? tr('{version} 可以下載', { version: update.version }) : '' }[update.status];
  return <>
    <div className="row updates">
      <button type="button" disabled={update.status === 'checking'} onClick={() => void window.kaji.checkUpdate()}>{tr('檢查更新')}</button>
      {update.status === 'new' && <DownloadButton update={update} />}
      <span role="status">{text}</span>
    </div>
    <div><Check on={s.checkUpdates} change={v => set({ checkUpdates: v })}>{tr('自動檢查更新')}</Check><small>{tr('啟動時和每天向 GitHub 查詢一次。有新版只會通知，不會自動安裝。')}</small></div>
  </>;
}

function About({ state, open, ...rest }: Part & { open(kind: 'privacy' | 'terms'): void }) {
  return <>
    <p><b>Kaji {state.version}</b></p>
    <Updates {...rest} state={state} />
    <p lang="en">This product isn&apos;t affiliated with or endorsed by Grinding Gear Games in any way.</p>
    <p>{tr('本工具與 Grinding Gear Games 無關，也未獲其認可。只讀取你自己複製的文字，不會操作遊戲。')}</p>
    <div className="row">
      <button type="button" onClick={() => open('privacy')}>{tr('隱私權政策')}</button>
      <button type="button" onClick={() => open('terms')}>{tr('服務條款')}</button>
    </div>
    <h3>{tr('授權')}</h3>
    <p>{tr('Kaji 的程式碼採用 GNU AGPL-3.0，原始碼公開在 GitHub。poe2db 的資料依 CC BY-NC-SA 3.0 授權，不在 AGPL 範圍內。')}</p>
    <div className="row"><button type="button" onClick={() => void window.kaji.openExternal(`https://github.com/${UPDATE_REPO}`)}>{tr('原始碼與來源標示')}</button></div>
    <h3>{tr('資料版本與來源')}</h3>
    <p>{tr('詞綴階級取自 Path of Building PoE2 的 1.0 資料，中文用字取自官方交易站與 poe2db 編年史。GGG 沒有公布權重，這裡用的是 poe2db 的社群權重，缺的部分由 Craft of Exile 或相近裝備補上，整理自 POE2 HTC 和 LazyPoe2（1.0.1）。特殊來源的詞綴、取得方式和互斥群組取自 poe2db 編年史，沒有權重。')}</p>
  </>;
}

/** 只支援條款用到的 Markdown：標題、清單、段落、粗體、行內程式碼 */
function Legal({ kind, lang, back }: { kind: 'privacy' | 'terms'; lang: Lang; back(): void }) {
  const text = kind === 'privacy' ? (lang === 'en' ? privacyEn : privacyZh) : lang === 'en' ? termsEn : termsZh;
  const inline = (s: string) => s.split(/(\*\*.+?\*\*|`.+?`)/).map((x, i) => (x.startsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : x.startsWith('`') ? <code key={i}>{x.slice(1, -1)}</code> : x));
  return <article className="legal">
    <button type="button" onClick={back}>{tr('回到關於')}</button>
    {text.trim().split(/\r?\n\r?\n/).map((b, i) => b.startsWith('## ') ? <h3 key={i}>{b.slice(3)}</h3> : b.startsWith('# ') ? <h2 key={i}>{b.slice(2)}</h2>
      : b.startsWith('- ') ? <ul key={i}>{b.split(/\r?\n/).map(l => <li key={l}>{inline(l.slice(2))}</li>)}</ul> : <p key={i}>{inline(b)}</p>)}
  </article>;
}
