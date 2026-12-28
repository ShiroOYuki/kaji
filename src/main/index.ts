import { join } from 'node:path';
import { watch } from 'node:fs';
import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, net, Notification, screen, shell, Tray } from 'electron';
import { writeFile } from 'node:fs/promises';
import modsJson from '../../data/mods.json';
import recipesJson from '../../data/recipes.json';
import icon from '../../build/icon.ico?asset';
import { parseItem, tr, type ParsedItem, type Pool, type Recipe } from '../core';
import type { Call, KajiApi, UpdateState } from '../shared';
import { createCloser, createReturner, GAME_COPY, parseCombo, startWatching, systemForeground, systemInput, type Foreground, type Input } from './input';
import { Store, type Bounds } from './store';
import { checkUpdate } from './updates';

const pools = modsJson as unknown as Pool[];
const builtin = recipesJson.recipes as unknown as Recipe[];

if (process.env.KAJI_USER_DATA) app.setPath('userData', process.env.KAJI_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();
else void app.whenReady().then(start);

function start() {
  app.setAppUserModelId('tw.kaji.overlay');
  const store = new Store(app.getPath('userData'), pools, builtin, app.getLocale(), app.getVersion());
  let item: ParsedItem | null = null;
  let hotkeyFailed = false;
  let quitting = false;
  let update: UpdateState = { status: 'idle' };

  // --- 視窗
  const web = { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, /* Chromium 的拼字檢查會自己上網下載字典 */ spellcheck: false };
  const load = (w: BrowserWindow, view: string) => {
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', e => e.preventDefault());
    const dev = process.env.ELECTRON_RENDERER_URL;
    return dev ? w.loadURL(`${dev}#${view}`) : w.loadFile(join(import.meta.dirname, '../renderer/index.html'), { hash: view });
  };

  function overlayBounds(): Bounds {
    const saved = store.overlay;
    // 換過螢幕配置時，存下來的位置可能已經在畫面外
    if (saved && screen.getAllDisplays().some(({ workArea: a }) => saved.x < a.x + a.width - 60 && saved.x + saved.width > a.x + 60 && saved.y >= a.y - 10 && saved.y < a.y + a.height - 60)) return saved;
    const a = screen.getPrimaryDisplay().workArea;
    const width = Math.min(860, a.width), height = Math.min(600, a.height);
    return { x: a.x + Math.round((a.width - width) / 2), y: a.y + 24, width, height };
  }

  const overlay = new BrowserWindow({
    ...overlayBounds(), minWidth: 520, minHeight: 260, show: false, frame: false, skipTaskbar: true, alwaysOnTop: true,
    maximizable: false, minimizable: false, fullscreenable: false, backgroundColor: '#170d0e', title: 'Kaji', icon, webPreferences: web,
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setOpacity(store.settings.opacity);
  const saveBounds = () => store.setOverlay(overlay.getBounds());
  // 測試時不碰使用者真正的視窗焦點
  const foreground = process.env.KAJI_TEST ? ((globalThis as { kajiFocus?: Foreground }).kajiFocus = { current: () => null, activate: () => {}, game: () => false }) : systemForeground();
  const focus = createReturner(foreground, () => overlay.isFocused());
  const hideOverlay = () => { focus.give(); overlay.hide(); };
  overlay.on('moved', () => { saveBounds(); focus.give(); });
  overlay.on('resized', () => { saveBounds(); focus.give(); });
  overlay.on('close', e => { if (!quitting) { e.preventDefault(); hideOverlay(); } });
  void load(overlay, 'overlay');

  const main = new BrowserWindow({
    width: 1180, height: 860, minWidth: 720, minHeight: 520, show: false, autoHideMenuBar: true, title: 'Kaji', icon, webPreferences: web,
  });
  main.removeMenu();
  main.on('close', e => { if (!quitting) { e.preventDefault(); main.hide(); } });
  void load(main, 'main');
  const showMain = () => { if (main.isMinimized()) main.restore(); main.show(); main.focus(); };
  if (!process.argv.includes('--hidden')) main.once('ready-to-show', showMain);

  const send = (channel: string, value: unknown) => { for (const w of [overlay, main]) if (!w.isDestroyed()) w.webContents.send(channel, value); };
  const state = () => store.state(hotkeyFailed ? [tr('快捷鍵 {key} 無法使用，可能被其他程式占用，請到設定換一組', { key: store.settings.hotkey })] : [], update);
  const broadcast = () => send('state', state());

  // --- 物品
  let lastText = '';
  /** asked：使用者明確指著這件按快捷鍵，通貨和寶石也要說明不支援 */
  function readItem(text: string, asked = false): ParsedItem | null {
    const found = parseItem(text, pools);
    // 通貨、寶石和一般文字不處理；認不出類別的裝備仍然送出，浮窗會說明原因
    if (!found || !(found.pool || found.rarity || found.ilvl || asked)) return null;
    lastText = text;
    item = found.rarity === 'unique' ? { ...found, pool: undefined, base: undefined, mods: [] } : found;
    send('item', item);
    return item;
  }
  // showInactive 不搶焦點，遊戲仍保有鍵盤
  const popup = () => {
    if (store.settings.position === 'cursor' && !overlay.isVisible()) {
      const p = screen.getCursorScreenPoint(), a = screen.getDisplayNearestPoint(p).workArea, { width, height } = overlay.getBounds(), gap = 28;
      // 右邊放不下就放左邊，兩邊都放不下才會蓋到滑鼠
      const x = p.x + gap + width <= a.x + a.width ? p.x + gap : Math.max(a.x, p.x - gap - width);
      overlay.setBounds({ x, y: Math.max(a.y, Math.min(p.y - 80, a.y + a.height - height)), width, height });
    }
    focus.note();
    overlay.showInactive();
    overlay.moveTop();
  };
  // 手動叫出時先讀一次剪貼簿，才不會停在更早的物品；不是裝備文字就維持原內容
  // 只有按快捷鍵才讀：GGG 規定每次手動按鍵最多讀一次剪貼簿
  const toggle = async (byKey: boolean) => {
    if (overlay.isVisible()) { hideOverlay(); return; }
    if (byKey) readItem(await input.read().catch(() => ''));
    popup();
  };
  // 測試時由測試程式提供按鍵與剪貼簿，不碰使用者真正的輸入
  const input = (process.env.KAJI_TEST ? ((globalThis as { kajiInput?: Input }).kajiInput = { down: () => false, typed: () => false, copy: () => {}, sequence: () => 0, read: async () => '' }) : systemInput(async () => clipboard.readText(), {
    handle: overlay.getNativeWindowHandle().readBigUInt64LE(),
    hook: (message, fn) => overlay.hookWindowMessage(message, (_w, l) => fn(l.readBigUInt64LE())),
  }));
  const close = createCloser({
    input, visible: () => store.settings.autoHide && overlay.isVisible(), pinned: () => store.settings.pinned, bagKey: () => store.settings.bagKey,
    outside: () => {
      const p = screen.getCursorScreenPoint(), b = overlay.getBounds(), edge = 6; // 邊緣留給拖曳縮放
      return p.x < b.x - edge || p.y < b.y - edge || p.x > b.x + b.width + edge || p.y > b.y + b.height + edge;
    },
    focused: () => BrowserWindow.getFocusedWindow() !== null,
    onClose: by => {
      if (by === 'key' || !overlay.isFocused()) { hideOverlay(); return; }
      // 配方選單展開時會超出浮窗範圍；點選單不會讓浮窗失去焦點，點別處才會
      // 選好配方後 Kaji 會自己把焦點還給遊戲，這不算點了別處
      const clicked = Date.now();
      setTimeout(() => { if (!overlay.isFocused() && focus.at < clicked) hideOverlay(); }, 150);
    },
  });
  // 快捷鍵按住不放會重複觸發，放開前只算一次
  let hotkeyHeld = false;
  const watching = startWatching({
    input, watching: () => store.settings.hotkey,
    onText: text => { if (readItem(text) && !overlay.isVisible()) popup(); },
  }, () => {
    if (hotkeyHeld) {
      const vk = parseCombo(store.settings.hotkey)?.vk ?? 0;
      // 快捷鍵本身用到 C 時，送出的複製會讓系統以為 C 已經放開，要看鍵盤的
      hotkeyHeld = vk === 0x43 ? input.typed(vk) : input.down(vk);
    }
    if (overlay.isVisible()) focus.note();
    close();
  });
  /** 按下快捷鍵：遊戲在前面就讓它複製指著的裝備再顯示；指著同一件或沒指著東西時再按一次是關閉 */
  function look() {
    if (hotkeyHeld) return;
    hotkeyHeld = true;
    if (!foreground.game()) { void toggle(true); return; }
    watching.grab(text => {
      const same = text === lastText;
      if (overlay.isVisible() && same) hideOverlay();
      else if (readItem(text, true) && !overlay.isVisible()) popup();
    }, () => void toggle(true));
  }

  if (process.env.KAJI_TEST) (globalThis as { kajiLook?: () => void }).kajiLook = look;

  // --- Agent（MCP）送來的配方
  function takeInbox(notify: boolean) {
    const waiting = store.pending();
    if (!store.settings.agentConfirm) for (const p of waiting) store.resolvePending(p.key, true);
    broadcast();
    if (!notify || !waiting.length || process.env.KAJI_TEST) return;
    const n = new Notification({ title: 'Kaji', body: store.settings.agentConfirm ? tr('Agent 送來新配方，按這裡確認') : tr('Agent 送來的配方已加入') });
    n.on('click', showMain);
    n.show();
  }
  let inboxTimer: NodeJS.Timeout | undefined;
  // 寫檔會連續觸發好幾次，稍等一下一起處理；自己刪檔時只更新畫面，不通知
  let known = store.pending().length;
  const inbox = watch(store.inboxDir, () => {
    clearTimeout(inboxTimer);
    inboxTimer = setTimeout(() => { const n = store.pending().length; takeInbox(n > known); known = store.pending().length; }, 200);
  });
  takeInbox(false);
  /** Kaji.exe 用 Node 模式執行 MCP 伺服器，使用者不必另外安裝 Node */
  function agentSetup() {
    const command = process.execPath, args = [join(app.getAppPath(), 'out/mcp/server.cjs')];
    const env = { ELECTRON_RUN_AS_NODE: '1', KAJI_USER_DATA: app.getPath('userData') };
    return {
      json: JSON.stringify({ mcpServers: { kaji: { command, args, env } } }, null, 2),
      claudeCode: `claude mcp add kaji --scope user ${Object.entries(env).map(([k, v]) => `-e "${k}=${v}"`).join(' ')} -- "${command}" "${args[0]}"`,
    };
  }

  // --- 偵測新版。測試時由測試程式假裝 GitHub，不連網
  const ask = process.env.KAJI_TEST ? async () => (globalThis as { kajiRelease?: () => Response }).kajiRelease?.() ?? new Response('', { status: 404 }) : (url: string, init: RequestInit) => net.fetch(url, init);
  async function lookForUpdate(byUser: boolean) {
    if (update.status === 'checking') return;
    const before = update;
    update = { status: 'checking' };
    broadcast();
    const found = await checkUpdate(app.getVersion(), ask);
    // 背景檢查剛好斷線時，保留先前找到的新版
    update = found.status === 'failed' && !byUser && before.status === 'new' ? before : found;
    broadcast();
    if (update.status !== 'new' || byUser || store.notified === update.version) return;
    // 同一版只通知一次
    store.setNotified(update.version);
    if (process.env.KAJI_TEST) return;
    const { url, version } = update;
    const n = new Notification({ title: 'Kaji', body: tr('Kaji {version} 出了，按這裡看更新內容', { version }) });
    n.on('click', () => void shell.openExternal(url));
    n.show();
  }
  const autoCheck = () => { if (store.settings.checkUpdates) void lookForUpdate(false); };
  // 剛開機時網路可能還沒連上，晚一點再問
  const firstCheck = setTimeout(autoCheck, process.env.KAJI_TEST ? 0 : 15_000);
  const dailyCheck = setInterval(autoCheck, 24 * 60 * 60 * 1000);

  // --- 快捷鍵與開機啟動
  function bindHotkey() {
    globalShortcut.unregisterAll();
    const key = store.settings.hotkey;
    // 遊戲自己的複製鍵只在旁邊看，不能註冊成全域快捷鍵，否則其他程式的 Ctrl+C 會失效
    if (GAME_COPY.includes(key)) { hotkeyFailed = false; return; }
    let ok = false;
    try { ok = globalShortcut.register(key, look); } catch { /* 格式無效，和被占用一樣處理 */ }
    hotkeyFailed = !ok;
  }
  bindHotkey();

  // --- 系統匣
  const tray = new Tray(icon);
  const labelTray = () => {
    tray.setToolTip(tr('Kaji 做裝速查'));
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: tr('開啟主視窗'), click: showMain },
      { label: tr('顯示或隱藏浮窗'), click: () => void toggle(false) },
      { type: 'separator' },
      { label: tr('結束 Kaji'), click: () => app.quit() },
    ]));
  };
  labelTray();
  tray.on('double-click', showMain);

  // --- 畫面呼叫
  type Handlers = { [K in Call]: (...args: Parameters<KajiApi[K]>) => Awaited<ReturnType<KajiApi[K]>> | ReturnType<KajiApi[K]> };
  const handlers: Handlers = {
    getState: state,
    getItem: () => item,
    readItem: text => readItem(String(text)),
    saveRecipes: recipes => { store.saveRecipes(recipes); broadcast(); },
    deleteRecipe: id => { store.deleteRecipe(String(id)); broadcast(); },
    resolvePending: (key, accept) => { store.resolvePending(String(key), accept === true); broadcast(); },
    agentSetup,
    saveSettings: patch => {
      const before = store.settings;
      store.patchSettings(patch);
      const now = store.settings;
      if (now.hotkey !== before.hotkey) bindHotkey();
      if (now.language !== before.language) labelTray();
      if (now.launchAtLogin !== before.launchAtLogin && app.isPackaged) app.setLoginItemSettings({ openAtLogin: now.launchAtLogin, args: ['--hidden'] });
      overlay.setOpacity(now.opacity);
      broadcast();
    },
    exportFile: async (name, text) => {
      const r = await dialog.showSaveDialog(main, { defaultPath: name, filters: [{ name: tr('Kaji 配方'), extensions: ['json'] }] });
      if (r.canceled || !r.filePath) return false;
      await writeFile(r.filePath, text);
      return true;
    },
    copy: text => clipboard.writeText(String(text)),
    checkUpdate: () => lookForUpdate(true),
    openExternal: async url => { if (/^https:\/\//.test(url)) await shell.openExternal(url); },
    openRecipeFolder: async () => { await shell.openPath(store.recipeDir); },
    showMain,
    showDialog: kind => { overlay.hide(); main.webContents.send('dialog', kind); showMain(); },
    hideOverlay,
    releaseFocus: () => focus.give(),
  };
  for (const [name, fn] of Object.entries(handlers)) ipcMain.handle(name, (_e, ...args) => (fn as (...a: unknown[]) => unknown)(...args));

  app.on('second-instance', showMain);
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { clearTimeout(firstCheck); clearInterval(dailyCheck); watching.stop(); inbox.close(); globalShortcut.unregisterAll(); tray.destroy(); });
}
