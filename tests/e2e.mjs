// 啟動真正的程式走一遍主要流程。用法：node tests/e2e.mjs [Kaji.exe 路徑]
// 使用獨立的暫存資料夾，按鍵和剪貼簿都是假的，視窗放在螢幕外，不會影響你正在用的程式。
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { _electron } from 'playwright-core';

const exe = process.argv[2];
const dir = mkdtempSync(join(tmpdir(), 'kaji-e2e-'));
const shots = new URL('../test-results/', import.meta.url);
mkdirSync(shots, { recursive: true });
const launch = async () => {
  const app = await _electron.launch({ ...(exe ? { executablePath: exe, args: ['--hidden', '--lang=zh-TW'] } : { args: ['.', '--hidden', '--lang=zh-TW'] }), env: { ...process.env, KAJI_USER_DATA: dir, KAJI_TEST: '1' } });
  const find = async hash => { for (let i = 0; i < 100; i++) { const w = app.windows().find(x => x.url().endsWith(hash)); if (w) return w; await new Promise(r => setTimeout(r, 100)); } throw new Error('找不到視窗 ' + hash); };
  const main = await find('#main'), overlay = await find('#overlay');
  // 隱藏的視窗不會重繪，移到螢幕外再顯示主視窗
  await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.setPosition(-6000, -6000); BrowserWindow.getAllWindows().find(w => !w.isAlwaysOnTop()).showInactive(); });
  const errors = [];
  for (const w of [main, overlay]) { w.setDefaultTimeout(8000); w.on('pageerror', e => errors.push(e.message)); w.on('console', m => m.type() === 'error' && errors.push(m.text())); }
  return { app, main, overlay, errors };
};
const shot = (w, name) => w.screenshot({ path: new URL(name, shots).pathname.slice(1) });
const text = async (w, sel) => (await w.locator(sel).allInnerTexts()).join('\n');

// 可讀性下限：畫面上的字不小於 13px，文字和底色的對比至少 4.5:1
const readable = async (w, name) => {
  const bad = await w.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
    const lum = c => { const [r, g, b] = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const out = new Set(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const e = n.parentElement;
      if (!n.data.trim() || !e.checkVisibility() || e.closest('option,script,style,:disabled')) continue;
      const cs = getComputedStyle(e);
      let b = e, bg; do bg = rgba(getComputedStyle(b).backgroundColor); while (bg[3] < 255 && (b = b.parentElement));
      const [x, y] = [lum(rgba(cs.color)), lum(bg)], ratio = (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
      if (parseFloat(cs.fontSize) < 13 || ratio < 4.5) out.add(`${n.data.trim().slice(0, 20)} ${cs.fontSize} ${ratio.toFixed(2)}`);
    }
    return [...out];
  });
  assert.deepEqual(bad, [], name + '有看不清楚的字');
};

const ITEM = `物品種類: 法杖
稀有度: 稀有
末日 之歌
單挑法杖
--------
物品等級: 81
--------
{ 前綴 "甲" (階級: 1) — 傷害 }
55(52-57)%更多法術傷害
{ 後綴 "乙" (階級: 4) — 施放 }
增加18(17-20)%施法速度`;

let s = await launch();
try {
  const { main, overlay } = s;
  await main.locator('.mod').first().waitFor();
  assert.equal(await main.locator('.rec .row select').inputValue(), 'dueling-wand-crit-caster', '預設配方');
  await shot(main, 'main.png');

  // 系統匣和視窗用的 icon 讀得到（打包後在 asar 裡）
  const iconSize = await s.app.evaluate(({ app, nativeImage }) => {
    const fs = process.getBuiltinModule('node:fs'), dir = app.getAppPath() + '/out/main/chunks/';
    return nativeImage.createFromPath(dir + fs.readdirSync(dir).find(f => f.endsWith('.ico'))).getSize();
  });
  assert.ok(iconSize.width >= 16, 'icon 讀不到');

  // 物品 → 浮窗與主視窗都跟著切換
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill('隨便的文字');
  await main.getByRole('button', { name: '讀取物品' }).click();
  await main.getByText('讀不出裝備類別').waitFor();
  await main.getByLabel('物品文字').fill(ITEM);
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.getByRole('heading', { name: '單挑法杖' }).waitFor();
  await s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).showInactive());
  assert.match(await text(overlay, 'header'), /物等 81/);
  assert.equal(await overlay.locator('.slot.got').count(), 2, '已有兩條詞綴');
  assert.equal(await overlay.locator('.slot:not(.got)').count(), 4, '前後綴各剩兩格');
  assert.match(await text(overlay, '.verdict'), /有詞綴要換掉，還缺法術等級、施法速度、法術暴擊率/);
  assert.match(await text(overlay, '.verdict'), /更多法術傷害已達標/);
  assert.match(await text(overlay, '.verdict'), /施法速度只有 T\d/);
  assert.ok(await overlay.locator('section.p .line').count() >= 4, '前綴列出全部大項');
  assert.ok(await overlay.locator('section.s .line:not(.kid)').count() >= 9, '後綴列出其餘大項');
  await shot(overlay, 'overlay.png');
  // 右下切到完整詞綴：依取得方式分區，每條都列出來
  await overlay.getByRole('button', { name: '全部詞綴' }).click();
  await overlay.locator('.zone').first().waitFor();
  assert.deepEqual(await overlay.locator('.zone h2 button').evaluateAll(b => b.map(x => x.childNodes[1].textContent)).then(x => [x[0], x[1], x.at(-2)]), ['基礎', '鮮血標記', '汙染']);
  const every = JSON.parse(readFileSync(new URL('../data/mods.json', import.meta.url), 'utf8')).find(p => p.id === 'wand').mods.length;
  assert.equal(await overlay.locator('.all .line').count(), every, '完整詞綴頁要列出全部');
  assert.equal(await overlay.locator('.all .have').count(), 2, '已有的要標出來');
  await readable(overlay, '完整詞綴頁');
  await shot(overlay, 'overlay-all.png');
  await overlay.locator('.zone h2 button').first().click();
  await overlay.locator('.zone').first().locator('.pair').waitFor({ state: 'detached' });
  await shot(overlay, 'overlay-all-2.png');
  await overlay.locator('.zone h2 button').first().click();
  await overlay.locator('.all .linerow').first().click();
  await overlay.locator('.all .tiers').waitFor();
  await overlay.locator('.all .linerow').first().click();
  const old = await s.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => x.isAlwaysOnTop()), o = w.getSize(); w.setSize(520, 470); return o; });
  await overlay.waitForTimeout(300);
  await shot(overlay, 'overlay-all-narrow.png');
  assert.equal(await overlay.evaluate(() => { const c = document.querySelector('.all'), h = document.querySelector('header'); return c.scrollWidth > c.clientWidth || h.scrollWidth > h.clientWidth; }), false, '最窄時超出');
  await s.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find(x => x.isAlwaysOnTop()).setSize(w, h), old);
  await overlay.getByRole('button', { name: '推薦', exact: true }).click();
  await overlay.locator('.cols').waitFor();
  // 齒輪在浮窗裡直接顯示設定頁，可以返回。測試時不讓主視窗搶走使用者正在用的視窗焦點
  await s.app.evaluate(({ BrowserWindow }) => { const m = BrowserWindow.getAllWindows().find(w => !w.isAlwaysOnTop()); m.show = () => m.showInactive(); m.focus = () => {}; });
  await overlay.getByRole('button', { name: '設定' }).click();
  await overlay.getByRole('heading', { name: '設定', exact: true }).waitFor();
  assert.equal(await main.locator('.settings-page').count(), 0, '主視窗不跟著換頁');
  for (const [i, name] of ['一般', '快捷鍵', '浮窗', '清單', '配方與備份', 'Agent 連線', '關於'].entries()) {
    await overlay.locator('.settings-page nav').getByRole('button', { name, exact: true }).click();
    await readable(overlay, '浮窗設定 ' + name);
    assert.equal(await overlay.evaluate(() => { const c = document.querySelector('.settings-page'); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollHeight <= innerHeight + 1; }), true, `浮窗設定 ${name} 超出`);
    await shot(overlay, `overlay-settings-${i}.png`);
  }
  await overlay.getByRole('button', { name: '隱私權政策' }).click();
  await overlay.getByRole('heading', { name: 'Kaji 會讀取什麼' }).waitFor();
  await shot(overlay, 'overlay-privacy.png');
  await overlay.locator('.settings-page nav').getByRole('button', { name: '快捷鍵' }).click();
  await overlay.getByLabel('背包鍵').press('b');
  await overlay.waitForFunction(() => [...document.querySelectorAll('input')].some(i => i.value === 'B'));
  await overlay.getByRole('button', { name: '恢復預設按鍵' }).click();
  await overlay.waitForFunction(() => [...document.querySelectorAll('input')].some(i => i.value === 'I'));
  await overlay.getByRole('button', { name: '回到詞綴' }).click();
  await overlay.locator('.cols').waitFor();
  await overlay.getByRole('button', { name: '設定' }).click();
  await overlay.keyboard.press('Escape');
  await overlay.locator('.cols').waitFor();

  // 遊戲寫「增加30%移動速度」，要對到第一名那條，不能另列成清單外
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill('物品種類: 鞋子\n稀有度: 魔法\n獵豹的 術士護腿\n--------\n護甲: 60\n能量護盾: 20\n--------\n物品等級: 82\n--------\n{ 前綴 "獵豹的" (階級: 2) — 速度 }\n增加30%移動速度');
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.getByRole('heading', { name: /術士護腿/ }).waitFor();
  await overlay.locator('.slot.got', { hasText: '增加30%移動速度' }).getByText('T2').waitFor();
  assert.match(await text(overlay, '.verdict'), /繼續敲，還缺生命、2 條抗性\s*跑速 30%已達標/);
  // 已有的詞綴也能點，列出全部階級；物等 82 全部出得了
  await overlay.locator('.slot.got button').click();
  assert.equal(await overlay.locator('.tiers tbody tr').count(), 6, '移動速度有 6 階');
  assert.match(await overlay.locator('.tiers tr.on').innerText(), /T2\s+65\s+30\s[\s\S]*\d%/);
  await shot(overlay, 'overlay-tier-slot.png');
  // 一次只開一張
  await overlay.locator('.linerow', { hasText: '混沌抗性' }).first().click();
  assert.equal(await overlay.locator('.tiers').count(), 1);
  const share = await overlay.locator('.line', { hasText: '混沌抗性' }).first().locator('em').innerText();
  assert.ok((await overlay.locator('.tiers tfoot').innerText()).includes(share), '各階合計等於列上的機率');
  await shot(overlay, 'overlay-tier-line.png');
  await overlay.locator('.linerow', { hasText: '混沌抗性' }).first().click();
  assert.equal(await overlay.getByText('清單裡沒有這條').count(), 0, '移動速度要對到原本那條');
  await shot(overlay, 'overlay-movespeed.png');
  // 相鄰階級數值重疊：進階複製看範圍，一般複製分不出就兩階都列
  for (const [body, tier, name] of [['{ 前綴 "甲" (階級: 2) — 傷害 }\n攻擊附加12(10-15)至25(18-26)物理傷害', 'T2', 'overlay-overlap'], ['攻擊附加12至25物理傷害', 'T1–T2', 'overlay-overlap-plain']]) {
    await main.getByRole('button', { name: '貼上物品' }).click();
    await main.getByLabel('物品文字').fill('物品種類: 箭袋\n稀有度: 稀有\n某 某\n闊頭箭袋\n--------\n物品等級: 80\n--------\n' + body);
    await main.getByRole('button', { name: '讀取物品' }).click();
    await overlay.locator('.slot.got').getByText(tier, { exact: true }).waitFor();
    await overlay.locator('.slot.got button').click();
    assert.equal(await overlay.locator('.tiers tr.on').count(), tier === 'T2' ? 1 : 2);
    await shot(overlay, name + '.png');
    await overlay.locator('.slot.got button').click();
  }
  // 物等不足的階級：字體和其他列相同、前三欄劃掉、寫裝等不足
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill('物品種類: 鞋子\n稀有度: 普通\n新鞋子\n--------\n能量護盾: 30\n--------\n物品等級: 50');
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.locator('header p', { hasText: '物等 50' }).waitFor();
  await overlay.locator('.linerow', { hasText: '生命' }).first().click();
  await overlay.locator('.tiers tr.low').first().waitFor();
  assert.deepEqual(await overlay.locator('.tiers').evaluate(t => { const c = (r, i) => getComputedStyle(r.cells[i]), low = t.querySelector('.low'), ok = t.querySelector('tbody tr:not(.low)'); return [low.cells[3].innerText, c(low, 0).fontSize === c(ok, 0).fontSize && c(low, 0).fontWeight === c(ok, 0).fontWeight && c(low, 0).textAlign === c(ok, 0).textAlign, c(low, 2).textDecorationLine, c(low, 3).textDecorationLine]; }), ['裝等不足', true, 'line-through', 'none']);
  await shot(overlay, 'overlay-low.png');
  await overlay.locator('.linerow', { hasText: '生命' }).first().click();
  // 鞋子：三抗一大項，免疫冰緩在鮮血標記裡
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill('物品種類: 鞋子\n稀有度: 普通\n新鞋子\n--------\n能量護盾: 30\n--------\n物品等級: 82');
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.locator('header p', { hasText: '鞋子（能量護盾）・物等 82' }).waitFor();
  assert.equal(await overlay.getByText('可並存').count(), 0, '可並存不必標');
  const line = name => overlay.locator('.line', { hasText: name }).first();
  await line('元素與混沌雙抗').locator('i.desecrated').waitFor();
  await line('鮮血標記').locator('i.bloodmark').waitFor();
  await line('鮮血標記').getByText('擇一').waitFor();
  // 已敲到的仍列在下方並標示；收在大項裡時，大項也標出階級，展開後看得到是哪一條
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill('物品種類: 鞋子\n稀有度: 稀有\n某 某\n術士護腿\n--------\n護甲: 60\n能量護盾: 20\n--------\n物品等級: 82\n--------\n{ 前綴 "甲" (階級: 2) }\n增加30%移動速度\n{ 後綴 "乙" }\n+31(31-35)%火焰抗性');
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.locator('.cols .line.have', { hasText: '移動速度' }).getByText(/^已有 T/).waitFor();
  const fold = overlay.locator('.cols section.s .line.have');
  assert.equal(await fold.count(), 1, '收合時只有大項一行');
  assert.match(await fold.innerText(), /元素抗性[^]*已有 T\d/);
  await fold.locator('button').click();
  assert.equal(await overlay.locator('.cols section.s .line.kid.have').count(), 1, '展開後列出已敲到的那條');
  assert.match(await overlay.locator('.cols section.s .line.kid.have').innerText(), /火焰抗性[^]*已有 T\d/);
  await readable(overlay, '已敲到的詞綴 ');
  await shot(overlay, 'overlay-owned.png');
  await fold.first().locator('button').click();

  // 偵測更新：假裝 GitHub 有新版
  const settingsAbout = async w => { await w.getByRole('button', { name: '設定' }).click(); await w.locator('.settings-page nav').getByRole('button', { name: '關於' }).click(); };
  await settingsAbout(overlay);
  await overlay.getByText('還沒有發布過任何版本').waitFor();
  await s.app.evaluate(() => { globalThis.kajiRelease = () => new Response(JSON.stringify({ tag_name: 'v99.0.0' })); });
  await overlay.getByRole('button', { name: '檢查更新', exact: true }).click();
  await overlay.getByText('99.0.0 可以下載').waitFor();
  await readable(overlay, '更新 ');
  await shot(overlay, 'overlay-update.png');
  await overlay.getByRole('button', { name: '回到詞綴' }).click();
  await overlay.locator('header .dot').waitFor();
  await main.locator('.news', { hasText: 'Kaji 99.0.0 出了' }).waitFor();
  await readable(main, '更新 ');
  await shot(main, 'main-update.png');
  await s.app.evaluate(() => { globalThis.kajiRelease = () => new Response('', { status: 500 }); });
  await settingsAbout(overlay);
  await overlay.getByRole('button', { name: '檢查更新', exact: true }).click();
  await overlay.getByText('連不上 GitHub').waitFor();
  await overlay.getByRole('button', { name: '回到詞綴' }).click();
  await main.locator('.news').waitFor({ state: 'detached' });
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill('物品種類: 鞋子\n稀有度: 普通\n新鞋子\n--------\n能量護盾: 30\n--------\n物品等級: 82');
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.locator('.cols .line.have').first().waitFor({ state: 'detached' });
  // 下拉選單展開後用 Kaji 的樣式，不超出視窗；Esc 只收起選單
  for (const [w, sel, name] of [[overlay, 'header select', 'dropdown-overlay'], [main, '.pick select', 'dropdown-main'], [main, 'select.pri', 'dropdown-priority']]) {
    const box = w.locator(sel).first();
    await box.click();
    await w.waitForFunction(q => document.querySelector(q).matches(':open'), sel);
    const look = await box.evaluate(e => { const p = getComputedStyle(e, '::picker(select)'), o = [...e.options].map(x => x.getBoundingClientRect()); return { look: p.appearance, same: p.backgroundColor === getComputedStyle(document.body).backgroundColor, wide: o.every(r => r.left >= 0 && r.right <= innerWidth), one: e.getBoundingClientRect().height < 60, top: o[0].height > 20 }; });
    assert.deepEqual(look, { look: 'base-select', same: true, wide: true, one: true, top: true }, name);
    await shot(w, name + '.png');
    await w.keyboard.press('Escape');
    await w.waitForFunction(q => !document.querySelector(q).matches(':open'), sel);
  }
  assert.equal(await s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).isVisible()), true, 'Esc 只收起選單，不關浮窗');
  // 收合項目：箭頭收合朝右、展開朝下
  const arrows = (w, open) => w.waitForFunction(want => {
    const all = [...document.querySelectorAll('.chevron')].filter(c => c.closest('[aria-expanded]')?.getAttribute('aria-expanded') === String(want));
    return all.length > 0 && all.every(c => { const m = new DOMMatrix(getComputedStyle(c).transform); return want ? Math.abs(m.b - 1) < .01 : m.isIdentity; });
  }, open, { timeout: 5000 });
  for (const w of [overlay, main]) {
    await arrows(w, false);
    const fold = w.locator('button[aria-expanded=false]:has(.chevron)').first();
    await fold.click();
    await arrows(w, true);
    await arrows(w, false);
    if (w === overlay) await shot(overlay, 'overlay-chevron.png');
    await w.locator('button[aria-expanded=true]:has(.chevron)').first().click();
  }
  await overlay.getByRole('button', { name: '全部詞綴' }).click();
  await arrows(overlay, true);
  await overlay.getByRole('button', { name: '推薦', exact: true }).click();
  await overlay.locator('.cols').waitFor();
  assert.deepEqual(await overlay.locator('.goal b').allInnerTexts(), ['移動速度', '生命', '元素抗性', '混沌抗性', '元素與混沌雙抗'], '推薦標在還缺的目標上');
  assert.equal(await overlay.locator('.cols').evaluate(c => c.scrollHeight <= c.clientHeight), true, '前十大項不用捲動');
  await shot(overlay, 'overlay-boots.png');
  // 預設收合，點標題展開再收合；大項、細項的文字左緣在同一條線上
  const child = overlay.locator('.kid', { hasText: '無法被冰凍' }), head = line('鮮血標記').locator('button');
  assert.equal(await overlay.locator('.kid').count() + await main.locator('.child').count(), 0, '大項預設收合');
  await head.click();
  await child.waitFor();
  await head.click();
  await child.waitFor({ state: 'detached' });
  await head.click();
  await child.locator('button').click();
  await overlay.getByText('特殊取得，沒有機率資料').waitFor();
  assert.doesNotMatch(await overlay.locator('.tiers tbody').innerText(), /%\s*$/, '特殊取得不寫機率');
  await child.scrollIntoViewIfNeeded();
  await shot(overlay, 'overlay-special.png');
  await readable(overlay, '浮窗階級表');
  await child.locator('button').click();
  await main.locator('.group', { hasText: '鮮血標記' }).locator('button.text').click();
  await main.locator('.child', { hasText: '無法被冰凍' }).waitFor();
  for (const [w, sel] of [[overlay, '.linerow b'], [main, '.text b']]) {
    const lefts = await w.locator('.cols section').evaluateAll((all, sel) => all.map(s => [...new Set([...s.querySelectorAll(sel)].map(b => Math.round(b.getBoundingClientRect().left)))]), sel);
    assert.ok(lefts.length >= 2 && lefts.every(x => x.length === 1), `文字左緣沒有對齊：${JSON.stringify(lefts)}`);
  }
  assert.equal(await main.getByRole('button', { name: '整項下移：元素抗性' }).count(), 1, '大項可以整項移動');
  await main.getByText('怎麼看這張表').click();
  await shot(main, 'main-legend.png');
  for (const colorScheme of ['dark', 'light']) { await main.emulateMedia({ colorScheme }); await main.waitForTimeout(100); await readable(main, `主視窗 ${colorScheme} `); if (colorScheme === 'dark') await shot(main, 'main-dark.png'); }
  await main.emulateMedia({ colorScheme: null });
  await main.getByText('怎麼看這張表').click();
  await readable(overlay, '浮窗');
  const size = await s.app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find(x => x.isAlwaysOnTop()), old = w.getSize(); w.setSize(520, 470); return old; });
  await overlay.waitForTimeout(300);
  await shot(overlay, 'overlay-narrow.png');
  assert.equal(await overlay.evaluate(() => { const c = document.querySelector('.cols'); return c.scrollWidth > c.clientWidth; }), false, '最窄時不能左右捲動');
  await s.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find(x => x.isAlwaysOnTop()).setSize(w, h), size);
  await shot(main, 'main-boots.png');
  await main.locator('section.s .group', { hasText: '鮮血標記' }).evaluate(e => scrollTo(0, scrollY + e.getBoundingClientRect().top - 120));
  await shot(main, 'main-special.png');
  await main.evaluate(() => scrollTo(0, 0));

  // 全新類別、普通物品
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill('Item Class: Rings\nRarity: Normal\nAmethyst Ring\n--------\nItem Level: 75');
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.locator('header p', { hasText: '戒指・物等 75' }).waitFor();
  await main.waitForFunction(() => document.querySelector('.pick select')?.value === 'ring');

  // 編輯內建配方 → 存成自己的檔案
  const second = main.locator('main section').first().locator('.mod').nth(1);
  await second.locator('select.pri').selectOption('must');
  await main.waitForFunction(() => !document.querySelector('.rec .row select')?.selectedOptions[0].text.includes('內建'));
  assert.deepEqual(readdirSync(join(dir, 'recipes')), ['top-ring.json']);
  await main.locator('details.edit summary').first().click();
  await main.getByLabel('停手點（一行一條）').fill('三抗加生命就賣\n第二條');
  await main.getByLabel('停手點（一行一條）').blur();
  await overlay.locator('footer', { hasText: '三抗加生命就賣；第二條' }).waitFor();
  // 停手目標：改數量、新增、移除，浮窗的結論跟著變
  await main.getByLabel('目標 2 要幾條').selectOption('3');
  await overlay.locator('.verdict', { hasText: '3 條抗性' }).waitFor();
  await main.getByRole('button', { name: '新增目標' }).click();
  await main.getByLabel('目標 3 的名稱').waitFor();
  await shot(main, 'main-goals.png');
  await main.getByRole('button', { name: /^移除目標/ }).last().click();
  await main.getByLabel('目標 3 的名稱').waitFor({ state: 'detached' });
  await main.locator('main .mod:not(.group) .text').first().click();
  await main.locator('.detail table').waitFor();
  await main.getByRole('button', { name: '設為最低' }).first().click();
  await main.getByRole('button', { name: '取消最低' }).waitFor();
  await shot(main, 'main-edit.png');

  // 刪除與復原
  await main.locator('details.edit summary').first().click().catch(() => {});
  if (!(await main.getByRole('button', { name: '刪除這份配方' }).isVisible())) await main.locator('details.edit summary').first().click();
  await main.getByRole('button', { name: '刪除這份配方' }).click();
  await main.waitForFunction(() => document.querySelector('.rec .row select')?.selectedOptions[0].text.includes('內建'));
  assert.deepEqual(readdirSync(join(dir, 'recipes')), []);
  await main.getByRole('button', { name: '復原' }).click();
  await main.waitForFunction(() => !document.querySelector('.rec .row select')?.selectedOptions[0].text.includes('內建'));

  // 匯入：壞的、好的
  await main.getByRole('button', { name: '匯入 JSON' }).click();
  await main.getByLabel('配方 JSON').fill('{壞掉');
  await main.getByRole('button', { name: '檢查並匯入' }).click();
  await main.getByText('不是有效的 JSON').waitFor();
  await main.getByLabel('配方 JSON').fill(JSON.stringify({ format: 'kaji-recipe', version: 1, recipes: [{ id: 'e2e-staff', name: '測試長杖', pool: 'staff', bases: ['Chiming Staff'], minIlvl: 80, mods: [{ id: 'StaffMoreSpellDamage', priority: 'must' }, { id: 'nope', priority: 'ok' }] }] }));
  await main.getByRole('button', { name: '檢查並匯入' }).click();
  await main.getByText('略過不存在的詞綴 id「nope」').waitFor();
  await main.getByRole('button', { name: '關閉' }).click();
  assert.equal(await main.locator('.pick select').first().inputValue(), 'staff');

  // 浮窗觸發：只有按組合鍵才讀剪貼簿，不是裝備文字就不動
  await s.app.evaluate(({ BrowserWindow }) => {
    const fake = (globalThis.kajiFake = { keys: new Set(), auto: new Set(), seq: 0, text: '', copies: 0, hover: '' });
    Object.assign(globalThis.kajiInput, { down: vk => fake.keys.has(vk) || fake.auto.has(vk), typed: vk => fake.keys.has(vk), copy: () => { fake.copies++; if (fake.hover) setTimeout(() => { fake.text = fake.hover; fake.seq++; }, 60); }, sequence: () => fake.seq, read: async () => fake.text });
    // 使用者同時在用電腦，測試視窗偶爾會拿到焦點；Kaji 有焦點時背包鍵和 Esc 本來就不關浮窗，所以固定成沒有
    BrowserWindow.getFocusedWindow = () => null;
    BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).hide();
  });
  const input = (keys, copied) => s.app.evaluate(async (_e, [keys, copied]) => {
    const f = globalThis.kajiFake, wait = ms => new Promise(r => setTimeout(r, ms));
    f.keys = new Set(keys); await wait(80);
    if (copied) { f.text = copied; f.seq++; }
    await wait(150); f.keys = new Set(); await wait(1000);
  }, [keys, copied]);
  const shown = () => s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).isVisible());
  const copy = (base, lv) => `Item Class: X\nRarity: Normal\n${base}\n--------\nItem Level: ${lv}`;
  await input([], copy('Amethyst Ring', 70));
  assert.equal(await shown(), false, '隱藏時剪貼簿變動不觸發');
  await input([0x11, 0x43], '一般文字');
  assert.equal(await shown(), false, '複製一般文字不觸發');
  await input([0x11, 0x43]);
  assert.equal(await shown(), false, '遊戲沒有複製出東西時不觸發');
  await input([0x11, 0x43], copy('Amethyst Ring', 71));
  assert.equal(await shown(), true, 'Ctrl+C 觸發');
  await overlay.locator('header p', { hasText: '物等 71' }).waitFor();
  await input([], copy('Amethyst Ring', 99));
  assert.match(await text(overlay, 'header'), /物等 71/, '顯示中也要按組合鍵才更新');
  await input([0x11, 0x43], copy('Amethyst Ring', 72));
  await overlay.locator('header p', { hasText: '物等 72' }).waitFor();
  await input([0x11, 0x43], '一般文字');
  assert.match(await text(overlay, 'header'), /物等 72/, '不是裝備文字時保留原內容');
  assert.equal(await shown(), true);

  // 查價器自己送出的 Ctrl+C 不觸發，也不換掉正在看的內容
  const auto = (held, text) => s.app.evaluate(async (_e, [held, text]) => {
    const f = globalThis.kajiFake, wait = ms => new Promise(r => setTimeout(r, ms));
    f.keys = new Set(held); await wait(60);
    f.auto = new Set([0x11, 0x43]); f.text = text; f.seq++; await wait(60); f.auto = new Set(); await wait(300); f.keys = new Set(); await wait(800);
  }, [held, text]);
  await auto([0x11, 0x44], copy('Amethyst Ring', 60));
  assert.match(await text(overlay, 'header'), /物等 72/, '查價器複製時不換內容');
  await input([0x1b]);
  await auto([0x11, 0x44], copy('Amethyst Ring', 60));
  assert.equal(await shown(), false, '查價器複製時不跳浮窗');

  // 快捷鍵：遊戲在前面時送出一次複製再顯示；同一件再按是關閉，另一件是換內容，沒指著東西是開關
  const hotkey = k => main.evaluate(k => window.kaji.saveSettings({ hotkey: k }), k);
  const global = k => s.app.evaluate(({ globalShortcut }, k) => globalShortcut.isRegistered(k), k);
  assert.equal(await global('Ctrl+C'), false, 'Ctrl+C 不能註冊成全域快捷鍵，其他程式要照常能用');
  await hotkey('Ctrl+Alt+C');
  await input([0x11, 0x43], copy('Amethyst Ring', 64));
  assert.equal(await shown(), false, '改成 Ctrl+Alt+C 後，Ctrl+C 不觸發');
  await input([0x11, 0x12, 0x43], copy('Amethyst Ring', 64));
  assert.equal(await shown(), true, 'Ctrl+Alt+C 觸發');
  assert.equal(await global('Ctrl+Alt+C'), false);
  await input([0x1b]);
  await hotkey('Alt+K');
  await input([0x11, 0x43], copy('Amethyst Ring', 64));
  assert.equal(await shown(), false, '改成別的鍵後，Ctrl+C 不觸發');
  const look = (hover, game = true) => s.app.evaluate(async (_e, [hover, game]) => {
    const f = globalThis.kajiFake, wait = ms => new Promise(r => setTimeout(r, ms));
    globalThis.kajiFocus.game = () => game; f.hover = hover; f.copies = 0;
    f.keys = new Set([0x12, 0x4b]); globalThis.kajiLook(); await wait(50); globalThis.kajiLook(); // 按住不放的重複觸發
    await wait(100); f.keys = new Set(); await wait(700);
    globalThis.kajiFocus.game = () => false;
    return f.copies;
  }, [hover, game]);
  assert.equal(await look(copy('Amethyst Ring', 61)), 1, '按住也只送出一次複製');
  await overlay.locator('header p', { hasText: '物等 61' }).waitFor();
  assert.equal(await shown(), true, '快捷鍵顯示浮窗');
  await look(copy('Amethyst Ring', 62));
  await overlay.locator('header p', { hasText: '物等 62' }).waitFor();
  assert.equal(await shown(), true, '指著另一件是換內容');
  await look(copy('Amethyst Ring', 62));
  assert.equal(await shown(), false, '同一件再按是關閉');
  await look('');
  assert.equal(await shown(), true, '沒指著裝備時照樣開關');
  await look('');
  assert.equal(await shown(), false);
  await look('物品種類: 可堆疊通貨\n稀有度: 通貨\n崇高石\n--------\n堆疊數量: 1/20');
  await overlay.getByText('讀到的類別：可堆疊通貨').waitFor();
  await input([0x1b]);
  assert.equal(await look(copy('Amethyst Ring', 63), false), 0, '不在遊戲裡不送出按鍵');
  await input([0x1b]);
  await hotkey('Ctrl+C');
  await input([0x11, 0x43], copy('Amethyst Ring', 72));

  // 繁中版的白裝寫「種類」和「稀有度: 中」，不能沒反應；稀有度寫法沒見過時也一樣
  for (const [rarity, name] of [['中', '鳴響長杖'], ['沒見過', '極寒長杖']]) {
    await input([0x1b]);
    await input([0x11, 0x43], `種類: 長杖\n稀有度: ${rarity}\n${name}\n--------\n需求: 等級 25, 46 智慧\n--------\n物品等級: 80\n--------\n賦予技能: 等級 18 咒符之力`);
    assert.equal(await shown(), true, `稀有度 ${rarity} 要顯示浮窗`);
    await overlay.getByRole('heading', { name }).waitFor();
    if (rarity === '中') await shot(overlay, 'overlay-white.png');
  }

  // 陷阱要有清單；不支援的物品也要有反應，通貨維持安靜
  await input([0x11, 0x43], '物品種類: 陷阱\n稀有度: 稀有\n魔暴 儀器\n致命陷阱\n--------\n物品等級: 80\n--------\n附加85至125冰冷傷害\n+32點智慧');
  await overlay.getByRole('heading', { name: '致命陷阱' }).waitFor();
  assert.ok(await overlay.locator('section.s .line:not(.kid)').count() >= 9, '陷阱後綴至少十大項');
  assert.match(await text(overlay, '.verdict'), /剩幾格不確定\s*快捷鍵改成 Ctrl\+Alt\+C 就能算出來/);
  await shot(overlay, 'overlay-trap.png');
  await input([0x1b]);
  await input([0x11, 0x43], '物品種類: 可堆疊通貨\n稀有度: 通貨\n崇高石\n--------\n堆疊數量: 1/20');
  assert.equal(await shown(), false, '通貨不觸發');
  await input([0x11, 0x43], '物品種類: 珠寶\n稀有度: 稀有\n某某 某\n翡翠\n--------\n物品等級: 80');
  assert.equal(await shown(), true, '不支援的物品也顯示浮窗');
  await overlay.getByText('讀到的類別：珠寶').waitFor();
  await readable(overlay, '不支援的物品 ');
  await shot(overlay, 'overlay-unknown.png');
  await input([0x1b]);

  // 前後綴都滿的魔法長矛，要找的目標仍標推薦；精髓顯示中文名稱
  await input([0x11, 0x43], '物品種類: 長矛\n稀有度: 魔法\n展翼長矛\n--------\n物品等級: 81\n--------\n{ 前綴 "甲" (階級: 2) — 傷害 }\n增加70%物理傷害\n+168命中值\n{ 後綴 "乙" (階級: 1) — 生命 }\n以9.8%物理傷害偷取生命');
  await overlay.getByRole('heading', { name: '展翼長矛' }).waitFor();
  assert.ok((await overlay.locator('.goal b').allInnerTexts()).includes('攻擊速度'), '已滿也要標推薦');
  await shot(overlay, 'overlay-spear.png');
  // 用完浮窗把焦點還給遊戲（假的視窗代號 7），點內容和按叉叉都要還
  await s.app.evaluate(({ BrowserWindow }) => { const o = BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()), f = globalThis.kajiFake; f.given = []; f.focused = false; f.real = o.isFocused; o.isFocused = () => f.focused; Object.assign(globalThis.kajiFocus, { current: () => ({ id: 7, own: false }), activate: id => { f.given.push(id); f.focused = false; } }); });
  await input([]);
  const given = async act => { await s.app.evaluate(() => { globalThis.kajiFake.focused = true; }); await act(); await main.waitForTimeout(150); return s.app.evaluate(() => globalThis.kajiFake.given.splice(0)); };
  assert.deepEqual(await given(() => overlay.locator('.linerow').first().click()), [7], '點內容後還焦點');
  assert.deepEqual(await given(() => overlay.locator('header select').click()), [], '配方選單打開時不還');
  await overlay.keyboard.press('Escape');
  if (!await shown()) await input([0x11, 0x43], copy('Amethyst Ring', 74));
  assert.deepEqual(await given(() => overlay.getByRole('button', { name: '關閉浮窗' }).click()), [7], '按叉叉後還焦點');
  assert.equal(await shown(), false);
  await s.app.evaluate(({ BrowserWindow }) => { const f = globalThis.kajiFake; BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).isFocused = f.real; globalThis.kajiFocus.current = () => null; });
  await input([0x11, 0x43], '物品種類: 鞋子\n稀有度: 普通\n新鞋子\n--------\n能量護盾: 30\n--------\n物品等級: 82');
  await overlay.locator('.linerow', { hasText: '生命' }).first().click();
  await overlay.getByText('精髓：低階肉體精髓').waitFor();
  await shot(overlay, 'overlay-essence.png');
  await overlay.locator('.linerow', { hasText: '生命' }).first().click();
  await input([0x1b]);

  // 自動關閉：游標在螢幕上，浮窗在螢幕外，所以點擊算點在外面
  const close = async (keys, name) => { await input([0x11, 0x43], copy('Amethyst Ring', 73)); assert.equal(await shown(), true); await input(keys); assert.equal(await shown(), false, name); };
  await close([0x01], '點外面關閉');
  await close([0x49], '背包鍵關閉');
  await close([0x1b], 'Esc 關閉');
  // 釘選：點擊不關，背包鍵仍會關；取消後恢復
  await input([0x11, 0x43], copy('Amethyst Ring', 73));
  await overlay.getByRole('button', { name: '釘選', exact: true }).click();
  await overlay.locator('.pin.on').waitFor();
  await overlay.evaluate(() => document.activeElement.blur());
  await s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).blur());
  await input([0x01]);
  assert.equal(await shown(), true, '釘選時點擊不關');
  await shot(overlay, 'overlay-pinned.png');
  await input([0x49]);
  assert.equal(await shown(), false, '釘選時背包鍵仍會關');
  await input([0x11, 0x43], copy('Amethyst Ring', 73));
  await overlay.getByRole('button', { name: '已釘選' }).click();
  await overlay.locator('.pin.on').waitFor({ state: 'detached' });
  await input([0x1b]);

  // 設定
  await main.getByRole('button', { name: '貼上物品' }).click();
  await main.getByLabel('物品文字').fill(copy('Chiming Staff', 80));
  await main.getByRole('button', { name: '讀取物品' }).click();
  await overlay.locator('header p', { hasText: '長杖' }).waitFor();
  await main.getByRole('button', { name: '設定' }).click();
  const section = name => main.locator('.settings-page nav').getByRole('button', { name, exact: true }).click();
  await section('快捷鍵');
  assert.equal(await main.getByLabel(/^看裝備/).inputValue(), 'Ctrl+C', '預設快捷鍵');
  await shot(main, 'settings-hotkey.png');
  await main.getByLabel(/^看裝備/).press('F9');
  await main.waitForFunction(() => [...document.querySelectorAll('input')].some(i => i.value === 'F9'));
  await main.getByLabel('背包鍵').press('F9');
  await main.getByText('F9 已經用在「看裝備」，請換一組').waitFor();
  assert.equal(await main.getByLabel('背包鍵').inputValue(), 'I', '重複的按鍵不存');
  await main.getByLabel(/^看裝備/).press('Control+Alt+F9');
  await main.waitForFunction(() => [...document.querySelectorAll('input')].some(i => i.value === 'Ctrl+Alt+F9'));
  await main.getByText('請換一組').waitFor({ state: 'detached' });
  // 每一類都要看得清楚、窄視窗不左右捲動
  const wide = main.viewportSize() ?? await main.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  for (const [i, name] of ['一般', '快捷鍵', '浮窗', '清單', '配方與備份', 'Agent 連線', '關於'].entries()) {
    await section(name);
    for (const colorScheme of ['dark', 'light']) { await main.emulateMedia({ colorScheme }); await main.waitForTimeout(80); await readable(main, `設定 ${name} ${colorScheme} `); }
    await shot(main, `settings-${i}.png`);
    await main.setViewportSize({ width: 720, height: 700 });
    assert.equal(await main.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `設定 ${name} 窄視窗超出`);
    if (i === 3) await shot(main, 'settings-narrow.png');
    await main.setViewportSize(wide);
  }
  await main.emulateMedia({ colorScheme: null });
  await main.getByText("isn't affiliated with or endorsed by Grinding Gear Games").waitFor();
  await main.getByRole('button', { name: '隱私權政策' }).click();
  await main.getByRole('heading', { name: 'Kaji 會讀取什麼' }).waitFor();
  await shot(main, 'privacy.png');
  await main.getByRole('button', { name: '回到關於' }).click();
  await main.getByRole('button', { name: '服務條款' }).click();
  await main.getByRole('heading', { name: '遊戲規則' }).waitFor();
  await hotkey('Ctrl+C'); // 後面要用它叫出浮窗
  // 清單：每側幾項、預設展開、隱藏取得方式，浮窗馬上跟著變
  const lines = () => overlay.locator('section.s .line:not(.kid)').count();
  await input([0x11, 0x43], '物品種類: 鞋子\n稀有度: 普通\n新鞋子\n--------\n能量護盾: 30\n--------\n物品等級: 82');
  await overlay.locator('header p', { hasText: '鞋子' }).waitFor();
  await section('清單');
  const before = await lines();
  await main.getByLabel('浮窗每側顯示幾項').selectOption('5');
  await overlay.waitForFunction(n => document.querySelectorAll('section.s .line:not(.kid)').length < n, before);
  assert.ok(await lines() <= 5, JSON.stringify([before, await overlay.locator('section.s .line:not(.kid)').allInnerTexts()]));
  await main.getByLabel('大項預設展開').click();
  await overlay.locator('.kid').first().waitFor();
  await main.getByLabel('大項預設展開').click();
  await overlay.locator('.kid').first().waitFor({ state: 'detached' });
  await main.getByLabel('浮窗每側顯示幾項').selectOption('10');
  const special = () => overlay.locator('.cols i.desecrated, .cols i.essence').count();
  assert.ok(await special() > 0, '原本要有褻瀆或精髓');
  await main.getByRole('checkbox', { name: /^褻瀆/ }).click();
  await main.getByRole('checkbox', { name: /^精髓/ }).click();
  await overlay.waitForFunction(() => !document.querySelector('.cols i.desecrated, .cols i.essence'));
  await main.getByRole('checkbox', { name: /^褻瀆/ }).click();
  await main.getByRole('checkbox', { name: /^精髓/ }).click();
  // 文字放大後不能超出浮窗
  await section('浮窗');
  await main.getByLabel(/^文字大小/).fill('140');
  await overlay.locator('.overlay[style*="1.4"]').waitFor();
  await overlay.waitForTimeout(150);
  await shot(overlay, 'overlay-zoom.png');
  assert.equal(await overlay.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1), true, '放大後超出浮窗');
  await main.getByLabel('出現位置').selectOption('cursor');
  await main.waitForTimeout(150);
  await input([0x1b]);
  await input([0x11, 0x43], copy('Chiming Staff', 80));
  const placed = await s.app.evaluate(({ BrowserWindow, screen }) => { const w = BrowserWindow.getAllWindows().find(x => x.isAlwaysOnTop()), b = w.getBounds(), /* 用浮窗所在的螢幕比，使用者可能正好把滑鼠移到另一個螢幕 */ a = screen.getDisplayMatching(b).workArea; return b.x >= a.x - 1 && b.y >= a.y - 1 && b.x + b.width <= a.x + a.width + 1 && b.y + b.height <= a.y + a.height + 1; });
  assert.ok(placed, '跟著滑鼠時要留在螢幕內');
  await s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isAlwaysOnTop()).setPosition(-6000, -6000));
  await main.getByRole('button', { name: '恢復預設浮窗設定' }).click();
  await overlay.locator('.overlay[style*="zoom: 1;"]').waitFor();
  // 預設配方
  await section('配方與備份');
  await main.getByLabel('裝備類別').selectOption('staff');
  await main.getByLabel('預設配方').selectOption('e2e-staff');
  await main.locator('.chosen', { hasText: '測試長杖' }).waitFor();
  await main.getByRole('button', { name: '備份我的配方' }).click();
  await main.getByRole('heading', { name: '備份我的配方' }).waitFor();
  await main.getByRole('button', { name: '關閉' }).click();

  // 英文：每個畫面都不能留下中文，也不能超出
  await section('一般');
  await main.getByLabel('介面語言').selectOption('en');
  await main.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  const english = async (w, name) => {
    const left = await w.evaluate(() => {
      const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), han = /\p{Script=Han}/u;
      for (let n; (n = walk.nextNode());) if (han.test(n.data) && !n.parentElement.closest('[data-own],script,style,pre,textarea') && !/繁體中文|測試長杖|三抗加生命|第二條/.test(n.data)) out.push(n.data.trim().slice(0, 60));
      for (const e of document.querySelectorAll('[aria-label],[title],[placeholder]')) for (const a of ['aria-label', 'title', 'placeholder']) if (han.test(e.getAttribute(a) ?? '') && !/測試長杖/.test(e.getAttribute(a))) out.push(a + ' ' + e.getAttribute(a));
      return [...new Set(out)];
    });
    assert.deepEqual(left, [], name + '還有中文');
    assert.equal(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name + '超出畫面');
  };
  for (const [i, name] of ['General', 'Shortcuts', 'Overlay', 'List', 'Recipes', 'Agent connection', 'About'].entries()) { await section(name); await english(main, '英文設定 ' + name); if (i === 2 || i === 6) await shot(main, `en-settings-${i}.png`); }
  for (const name of ['Privacy policy', 'Terms of service']) { await main.getByRole('button', { name }).click(); await main.getByRole('heading', { name, exact: true }).waitFor(); await english(main, name); await main.getByRole('button', { name: 'Back to About' }).click(); }
  await main.getByRole('button', { name: 'Back to recipes' }).click();
  for (const [t, name] of [[copy('Amethyst Ring', 75), 'ring'], ['物品種類: 鞋子\n稀有度: 魔法\n獵豹的 術士護腿\n--------\n護甲: 60\n能量護盾: 20\n--------\n物品等級: 82\n--------\n{ 前綴 "獵豹的" (階級: 2) — 速度 }\n增加30%移動速度', 'boots'], [ITEM, 'wand']]) {
    await input([0x11, 0x43], t);
    await overlay.locator('.verdict').waitFor();
    await english(overlay, '英文浮窗 ' + name);
    await shot(overlay, `en-overlay-${name}.png`);
    await overlay.locator('.linerow').first().click();
    await overlay.getByRole('button', { name: 'All mods' }).click();
    await english(overlay, '英文浮窗全部 ' + name);
    if (name === 'wand') await shot(overlay, 'en-overlay-all.png');
    await overlay.getByRole('button', { name: 'Get', exact: true }).click();
    await overlay.getByRole('button', { name: 'Settings' }).click();
    await overlay.locator('.settings-page').waitFor();
    await english(overlay, '英文浮窗設定');
    await overlay.getByRole('button', { name: 'Back to mods' }).click();
    await english(main, '英文主視窗 ' + name);
    await shot(main, `en-main-${name}.png`);
  }
  await readable(overlay, '英文浮窗');
  await readable(main, '英文主視窗');
  await main.locator('details.edit summary').first().click();
  await english(main, '英文配方表單');
  for (const name of ['Import JSON', 'Export JSON', 'Instructions for AI', 'Paste item']) { await main.getByRole('button', { name }).first().click(); await main.locator('dialog h2').waitFor(); await english(main, name); await main.keyboard.press('Escape'); await main.locator('dialog').waitFor({ state: 'detached' }); }
  await input([0x1b]);
  await main.getByRole('button', { name: 'Settings' }).click();
  await section('General');
  await main.getByLabel('Interface language').selectOption('zh-Hant');
  await main.getByRole('button', { name: '回到配方' }).click();

  // Agent：照 Kaji 給的連線設定啟動 MCP 伺服器，讀資料、檢查、送配方，再由使用者確認
  const setup = JSON.parse((await main.evaluate(() => window.kaji.agentSetup())).json).mcpServers.kaji;
  assert.equal(setup.env.KAJI_USER_DATA, dir);
  const agent = new Client({ name: 'e2e-agent', version: '1.0.0' });
  await agent.connect(new StdioClientTransport({ ...setup, stderr: 'inherit' }));
  try {
    const call = async (name, args = {}) => { const o = await agent.callTool({ name, arguments: args }); return { bad: !!o.isError, text: o.content[0].text }; };
    assert.deepEqual((await agent.listTools()).tools.map(t => t.name).sort(), ['get_recipe', 'get_recipe_guide', 'list_item_classes', 'list_mods', 'list_recipes', 'save_recipes', 'validate_recipes']);
    const guide = (await call('get_recipe_guide')).text;
    assert.match(guide, /save_recipes/);
    assert.match(guide, /請遵守來源網站的規定/);
    assert.match((await call('list_item_classes')).text, /^ring \| 戒指/m);
    const mods = (await call('list_mods', { pool: 'ring', side: 'suffix', query: '混沌' })).text;
    assert.match(mods, /ChaosRes/);
    assert.ok((await call('list_mods', { pool: 'nope' })).bad);
    const sample = JSON.parse((await call('get_recipe', { id: 'top-ring' })).text).recipes[0];
    const mine = { ...sample, id: 'agent-ring', name: 'Agent 戒指', sources: [] };
    assert.ok((await call('save_recipes', { recipes: [{ ...mine, pool: 'nope' }] })).bad, '有錯誤時不送');
    assert.match((await call('validate_recipes', { recipes: [mine] })).text, /可匯入 1 份，錯誤 0/);
    const saved = await call('save_recipes', { recipes: [mine] });
    assert.equal(saved.bad, false, saved.text);
    await main.getByText('e2e-agent 送來 1 份配方').waitFor();
    assert.ok(!existsSync(join(dir, 'recipes', 'agent-ring.json')), '確認前不存檔');
    await main.locator('.inbox summary').click();
    await readable(main, 'Agent 配方 ');
    await shot(main, 'main-inbox.png');
    await main.getByRole('button', { name: '加入', exact: true }).click();
    await main.waitForFunction(() => document.querySelector('.rec .row select')?.value === 'agent-ring');
    assert.ok(existsSync(join(dir, 'recipes', 'agent-ring.json')));
    // 關掉確認後直接加入；關掉連線後什麼都讀不到
    await main.evaluate(() => window.kaji.saveSettings({ agentConfirm: false }));
    await call('save_recipes', { recipes: [{ ...mine, id: 'agent-auto', name: '自動加入' }] });
    await main.waitForFunction(() => [...document.querySelectorAll('.rec .row option')].some(o => o.value === 'agent-auto'));
    await main.evaluate(() => window.kaji.saveSettings({ agentAccess: false }));
    assert.ok((await call('list_recipes')).bad, '關閉連線後不能讀');
  } finally { await agent.close(); }
  await hotkey('Ctrl+Alt+F9');
  assert.deepEqual(s.errors, []);
  await s.app.close();

  // 重開後資料還在
  s = await launch();
  await s.main.locator('.mod').first().waitFor();
  assert.equal(await s.main.locator('.rec .row select').inputValue(), 'agent-ring');
  assert.equal(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')).settings.hotkey, 'Ctrl+Alt+F9');
  assert.ok(existsSync(join(dir, 'recipes', 'top-ring.json')));
  assert.deepEqual(s.errors, []);
  console.log('E2E 全部通過');
} catch (e) {
  await shot(s.main, 'fail-main.png').catch(() => {});
  await shot(s.overlay, 'fail-overlay.png').catch(() => {});
  console.error(e, s.errors);
  process.exitCode = 1;
} finally {
  await s.app.close().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
