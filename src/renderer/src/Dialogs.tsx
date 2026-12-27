import { useEffect, useRef, useState } from 'react';
import { poolName, prompt, today, tr, validate, wrap, type Pool, type Recipe } from '../../core';
import type { AppState } from '../../shared';
import { pools, recipeTitle } from './data';

export type DialogKind = 'import' | 'export' | 'ai' | 'item' | 'backup';
interface Props {
  kind: DialogKind;
  pool: Pool;
  recipe: Recipe | undefined;
  state: AppState;
  close(): void;
  save(r: Recipe[]): Promise<void>;
  onImported(r: Recipe): void;
  notify(text: string): void;
}

export function Dialog(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); }, []);
  const Body = { import: Import, export: Export, ai: Ai, item: Item, backup: Backup }[props.kind];
  return <dialog ref={ref} onClose={props.close}><Body {...props} /></dialog>;
}

function Import({ state, save, onImported, notify, close }: Props) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const run = async () => {
    const o = validate(text, pools);
    if (!o.recipes.length) { setMsg(tr('沒有匯入任何配方') + '\n' + o.errors.join('\n')); return; }
    try { await save(o.recipes); } catch { return; }
    onImported(o.recipes[0]!);
    const notes = [...o.errors, ...o.warnings];
    if (notes.length) setMsg(tr('已匯入 {n} 份配方\n需要留意：\n{notes}', { n: o.recipes.length, notes: notes.join('\n') }));
    else { notify(tr('已匯入 {n} 份配方', { n: o.recipes.length })); close(); }
  };
  const o = text.trim() ? validate(text, pools) : null;
  const overwrite = o?.recipes.filter(r => state.mine.includes(r.id)).map(recipeTitle) ?? [];
  return <>
    <h2>{tr('匯入配方')}</h2>
    <p>{tr('貼上 JSON、選擇檔案，或把檔案拖進來。')}</p>
    <textarea rows={12} spellCheck={false} aria-label={tr('配方 JSON')} value={text} autoFocus onChange={e => { setText(e.target.value); setMsg(''); }}
      onDragOver={e => e.preventDefault()} onDrop={e => { const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); void f.text().then(setText); } }} />
    {overwrite.length > 0 && !msg && <p className="warn">{tr('會覆蓋你現有的：')}{overwrite.join(tr('、'))}</p>}
    <p className="msg" role="status">{msg}</p>
    <div className="row">
      <button type="button" className="go" disabled={!text.trim()} onClick={() => void run()}>{tr('檢查並匯入')}</button>
      <label className="btn">{tr('選擇檔案')}<input type="file" accept=".json,application/json,text/plain" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void f.text().then(setText); e.target.value = ''; }} /></label>
      <button type="button" onClick={close}>{tr('關閉')}</button>
    </div>
  </>;
}

function CopyBox({ title, hint, text, file, close }: { title: string; hint: string; text: string; file?: string; close(): void }) {
  const [msg, setMsg] = useState('');
  return <>
    <h2>{title}</h2>
    <p>{hint}</p>
    <textarea rows={12} readOnly spellCheck={false} aria-label={title} value={text} />
    <p className="msg" role="status">{msg}</p>
    <div className="row">
      <button type="button" className="go" onClick={() => void window.kaji.copy(text).then(() => setMsg(tr('已複製')))}>{tr('複製')}</button>
      {file && <button type="button" onClick={() => void window.kaji.exportFile(file, text).then(ok => ok && setMsg(tr('已存檔')), (e: Error) => setMsg(tr('沒有存成功：') + e.message))}>{tr('存成檔案')}</button>}
      <button type="button" onClick={close}>{tr('關閉')}</button>
    </div>
  </>;
}

function Export({ recipe, state, close }: Props) {
  const [every, setEvery] = useState(!recipe);
  const mine = state.recipes.filter(r => state.mine.includes(r.id));
  const list = every || !recipe ? (mine.length ? mine : state.recipes) : [recipe];
  return <>
    {recipe && <label className="check"><input type="checkbox" checked={every} onChange={e => setEvery(e.target.checked)} />{mine.length ? tr('匯出我的全部配方') : tr('匯出全部內建配方')}</label>}
    <CopyBox title={list.length === 1 ? tr('匯出「{name}」', { name: recipeTitle(list[0]!) }) : tr('匯出 {n} 份配方', { n: list.length })} hint={tr('別人可以用「匯入 JSON」讀進去。')} text={JSON.stringify(wrap(list), null, 2)} file={(list.length === 1 ? list[0]!.id : 'kaji-recipes') + '.json'} close={close} />
  </>;
}

function Backup({ state, close, notify }: Props) {
  const mine = state.recipes.filter(r => state.mine.includes(r.id));
  const save = () => window.kaji.exportFile(`kaji-backup-${today()}.json`, JSON.stringify(wrap(mine), null, 2)).then(ok => { if (ok) { notify(tr('已備份 {n} 份配方', { n: mine.length })); close(); } }, (e: Error) => notify(tr('沒有存成功：') + e.message));
  return <>
    <h2>{tr('備份我的配方')}</h2>
    <p>{mine.length ? tr('把你的 {n} 份配方存成一個檔案，包含改過的內建配方。', { n: mine.length }) : tr('你還沒有自己的配方，沒有東西要備份。')}</p>
    <div className="row">
      {mine.length > 0 && <button type="button" className="go" onClick={() => void save()}>{tr('選擇位置並存檔')}</button>}
      <button type="button" onClick={close}>{tr('關閉')}</button>
    </div>
  </>;
}

function Ai({ pool, close }: Props) {
  return <CopyBox title={tr('給 AI 的說明')} hint={tr('複製後貼給任何 AI，再附上攻略或你的筆記，它會產出可以直接匯入的 JSON。內容已包含目前類別（{pool}）的全部詞綴 id。', { pool: poolName(pool) })} text={prompt(pool)} close={close} />;
}

function Item({ close }: Props) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  return <>
    <h2>{tr('貼上物品')}</h2>
    <p>{tr('平常在遊戲裡按組合鍵複製就會讀取，這裡給手動貼上用。')}</p>
    <textarea rows={12} spellCheck={false} aria-label={tr('物品文字')} value={text} autoFocus onChange={e => setText(e.target.value)} />
    <p className="msg" role="status">{msg}</p>
    <div className="row">
      <button type="button" className="go" onClick={() => void window.kaji.readItem(text).then(i => (i?.pool ? close() : setMsg(tr('讀不出裝備類別。請確認貼的是完整的物品文字，而且不是傳奇或通貨。'))))}>{tr('讀取物品')}</button>
      <button type="button" onClick={close}>{tr('關閉')}</button>
    </div>
  </>;
}
