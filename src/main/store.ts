// 使用者資料：每份配方一個 JSON 檔（格式和匯出檔相同），設定另存 settings.json。
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGES, matchLang, setLang, SOURCE, tr, validate, wrap, type Pool, type Recipe, type SourceKind } from '../core';
import { DEFAULTS, type AppState, type Settings, type UpdateState } from '../shared';
import { GAME_COPY, parseCombo } from './input';

export interface Bounds { x: number; y: number; width: number; height: number }

/** Agent 透過 MCP 送來、等使用者確認的配方 */
export interface Pending { key: string; from: string; recipes: Recipe[] }

interface SettingsFile { settings: Settings; hidden: string[]; overlay?: Bounds; /** 已經通知過的新版 */ notified?: string }

function writeJson(file: string, value: unknown) {
  // 先寫暫存檔再改名，寫到一半當機也不會毀掉原檔
  writeFileSync(file + '.tmp', JSON.stringify(value, null, 2));
  renameSync(file + '.tmp', file);
}

function cleanSettings(v: Partial<Settings> | undefined, fallback: Settings): Settings {
  const o = v ?? {};
  const inside = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && n >= lo && n <= hi;
  return {
    language: o.language === 'auto' || (typeof o.language === 'string' && Object.hasOwn(LANGUAGES, o.language)) ? o.language : fallback.language,
    position: o.position === 'fixed' || o.position === 'cursor' ? o.position : fallback.position,
    scale: inside(o.scale, 0.9, 1.4) ? o.scale : fallback.scale,
    top: inside(o.top, 1, 50) && Number.isInteger(o.top) ? o.top : fallback.top,
    expandGroups: typeof o.expandGroups === 'boolean' ? o.expandGroups : fallback.expandGroups,
    hiddenSources: Array.isArray(o.hiddenSources) ? o.hiddenSources.filter((k): k is SourceKind => typeof k === 'string' && Object.hasOwn(SOURCE, k)) : fallback.hiddenSources,
    defaults: typeof o.defaults === 'object' && o.defaults && !Array.isArray(o.defaults) ? Object.fromEntries(Object.entries(o.defaults).filter(([, id]) => typeof id === 'string').slice(0, 200)) : fallback.defaults,
    autoHide: typeof o.autoHide === 'boolean' ? o.autoHide : fallback.autoHide,
    bagKey: typeof o.bagKey === 'string' && parseCombo(o.bagKey, true) ? o.bagKey : fallback.bagKey,
    hotkey: typeof o.hotkey === 'string' && parseCombo(o.hotkey) ? o.hotkey : fallback.hotkey,
    opacity: typeof o.opacity === 'number' && o.opacity >= 0.5 && o.opacity <= 1 ? o.opacity : fallback.opacity,
    pinned: typeof o.pinned === 'boolean' ? o.pinned : fallback.pinned,
    agentAccess: typeof o.agentAccess === 'boolean' ? o.agentAccess : fallback.agentAccess,
    agentConfirm: typeof o.agentConfirm === 'boolean' ? o.agentConfirm : fallback.agentConfirm,
    launchAtLogin: typeof o.launchAtLogin === 'boolean' ? o.launchAtLogin : fallback.launchAtLogin,
    checkUpdates: typeof o.checkUpdates === 'boolean' ? o.checkUpdates : fallback.checkUpdates,
  };
}

export class Store {
  readonly recipeDir: string;
  /** MCP 伺服器把配方放在這裡，由 Kaji 主程式收進來 */
  readonly inboxDir: string;
  private readonly file: string;
  private readonly mine = new Map<string, Recipe>();
  private data: SettingsFile = { settings: DEFAULTS, hidden: [] };
  readonly loadProblems: string[] = [];

  constructor(dir: string, private readonly pools: Pool[], private readonly builtin: Recipe[], /** 系統語言 */ private readonly locale = 'zh-TW', private readonly version = '') {
    this.recipeDir = join(dir, 'recipes');
    this.inboxDir = join(dir, 'inbox');
    this.file = join(dir, 'settings.json');
    mkdirSync(this.recipeDir, { recursive: true });
    mkdirSync(this.inboxDir, { recursive: true });
    this.loadSettings();
    setLang(this.lang);
    this.loadRecipes();
  }

  private loadSettings() {
    let raw: string;
    try { raw = readFileSync(this.file, 'utf8'); } catch { return; } // 第一次啟動
    try {
      const o = JSON.parse(raw) as Partial<SettingsFile>;
      // 1.6.0 以前複製鍵和快捷鍵分開，快捷鍵預設是 Alt+K。現在只剩一個：沒改過的換成自訂的複製鍵或新的預設；
      // 關掉「按 Ctrl+C 顯示」的人原本就只用 Alt+K，照舊
      const { copyKeys: old, autoShow } = (o.settings ?? {}) as { copyKeys?: unknown; autoShow?: unknown }, custom = Array.isArray(old) ? old.find(k => !GAME_COPY.includes(k)) : undefined;
      if (autoShow === true && o.settings!.hotkey === 'Alt+K') o.settings!.hotkey = custom ?? DEFAULTS.hotkey;
      this.data = { settings: cleanSettings(o.settings, DEFAULTS), hidden: Array.isArray(o.hidden) ? o.hidden : [], overlay: o.overlay, ...(typeof o.notified === 'string' && { notified: o.notified }) };
    } catch {
      renameSync(this.file, this.file + '.bad');
      this.loadProblems.push(tr('設定檔損壞，已改用預設值，原檔保留為 settings.json.bad'));
    }
  }

  private loadRecipes() {
    for (const name of readdirSync(this.recipeDir).filter(n => n.endsWith('.json'))) {
      const o = validate(readFileSync(join(this.recipeDir, name), 'utf8'), this.pools);
      const r = o.recipes[0];
      // 1.2.0 以前存的配方沒有目標，沿用同一份內建配方的
      const goals = r && !r.goals && this.builtin.find(b => b.id === r.id)?.goals;
      if (goals) r.goals = goals;
      if (r && name.toLowerCase() === r.id.toLowerCase() + '.json') this.mine.set(r.id, r);
      else this.loadProblems.push(tr('配方檔 {name} 讀不進來，請改用「匯入」：{why}', { name, why: o.errors[0] ?? tr('檔名和配方 id 不同') }));
    }
  }

  private saveSettingsFile() { writeJson(this.file, this.data); }

  get settings() { return this.data.settings; }
  get lang() { return this.settings.language === 'auto' ? matchLang(this.locale) : this.settings.language; }
  get overlay() { return this.data.overlay; }
  setOverlay(b: Bounds) { this.data.overlay = b; this.saveSettingsFile(); }
  get notified() { return this.data.notified; }
  setNotified(version: string) { this.data.notified = version; this.saveSettingsFile(); }
  patchSettings(patch: Partial<Settings>) {
    this.data.settings = cleanSettings({ ...this.data.settings, ...patch }, this.data.settings);
    setLang(this.lang);
    this.saveSettingsFile();
  }

  saveRecipes(input: unknown) {
    const o = validate(input, this.pools);
    if (o.errors.length) throw new Error(o.errors.join('\n'));
    for (const r of o.recipes) {
      writeJson(join(this.recipeDir, r.id + '.json'), wrap([r]));
      for (const id of this.mine.keys()) if (id.toLowerCase() === r.id.toLowerCase()) this.mine.delete(id);
      this.mine.set(r.id, r);
    }
    const saved = new Set(o.recipes.map(r => r.id));
    if (this.data.hidden.some(id => saved.has(id))) {
      this.data.hidden = this.data.hidden.filter(id => !saved.has(id));
      this.saveSettingsFile();
    }
  }

  /** 刪除改過的內建配方會回到內建版本；再刪一次才會隱藏內建版本。 */
  deleteRecipe(id: string) {
    if (this.mine.delete(id)) rmSync(join(this.recipeDir, id + '.json'), { force: true });
    else if (this.builtin.some(r => r.id === id) && !this.data.hidden.includes(id)) {
      this.data.hidden.push(id);
      this.saveSettingsFile();
    }
  }

  addPending(recipes: Recipe[], from: string) {
    writeJson(join(this.inboxDir, `${Date.now()}-${randomUUID().slice(0, 8)}.json`), { ...wrap(recipes), from: from.slice(0, 60) });
  }

  pending(): Pending[] {
    return readdirSync(this.inboxDir).filter(n => n.endsWith('.json')).sort().flatMap(name => {
      try {
        const data = JSON.parse(readFileSync(join(this.inboxDir, name), 'utf8')) as { from?: unknown };
        const { recipes } = validate(data, this.pools);
        return recipes.length ? [{ key: name, from: typeof data.from === 'string' ? data.from : '', recipes }] : [];
      } catch { return []; }
    });
  }

  /** 收下或丟掉一批等待確認的配方 */
  resolvePending(key: string, accept: boolean) {
    const hit = this.pending().find(p => p.key === key);
    if (!hit) return;
    if (accept) this.saveRecipes(hit.recipes);
    rmSync(join(this.inboxDir, hit.key), { force: true });
  }

  state(problems: string[], update: UpdateState = { status: 'idle' }): AppState {
    return {
      recipes: [...this.builtin.filter(r => !this.mine.has(r.id) && !this.data.hidden.includes(r.id)), ...this.mine.values()],
      mine: [...this.mine.keys()],
      pending: this.pending(),
      settings: this.settings,
      lang: this.lang,
      version: this.version,
      update,
      problems: [...this.loadProblems, ...problems],
    };
  }
}
