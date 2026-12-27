// 主程序與畫面之間的介面
import type { Lang, ParsedItem, Recipe, SourceKind } from './core';

/** 發布新版的 GitHub repo */
export const UPDATE_REPO = 'ShiroOYuki/kaji';
/** none 還沒有發布過任何版本 */
export type UpdateState = { status: 'idle' | 'checking' | 'latest' | 'none' | 'failed' } | { status: 'new'; version: string; url: string };

export interface Settings {
  /** auto 跟著系統 */
  language: Lang | 'auto';
  /** 按下 copyKeys 時顯示浮窗 */
  autoShow: boolean;
  /** 叫出浮窗並讀取剪貼簿的組合鍵，不會攔截按鍵 */
  copyKeys: string[];
  /** 點浮窗以外的地方、按背包鍵或 Esc 時關閉浮窗 */
  autoHide: boolean;
  /** 釘選中：點擊不關閉，Esc 和背包鍵仍會關閉 */
  pinned: boolean;
  /** 遊戲裡開關背包的鍵 */
  bagKey: string;
  /** Electron accelerator 格式 */
  hotkey: string;
  /** 浮窗不透明度 0.5–1 */
  opacity: number;
  /** 浮窗出現在固定位置或滑鼠旁邊 */
  position: 'fixed' | 'cursor';
  /** 浮窗文字倍率 0.9–1.4 */
  scale: number;
  /** 浮窗每側列出前幾項 */
  top: number;
  /** 大項預設展開 */
  expandGroups: boolean;
  /** 不顯示的特殊取得方式 */
  hiddenSources: SourceKind[];
  /** 各類別的預設配方 id */
  defaults: Record<string, string>;
  /** 允許 Agent 透過 MCP 讀取資料和送配方進來 */
  agentAccess: boolean;
  /** Agent 送來的配方要先由使用者確認 */
  agentConfirm: boolean;
  launchAtLogin: boolean;
  /** 啟動時和每天向 GitHub 詢問有沒有新版 */
  checkUpdates: boolean;
}

export const DEFAULTS: Settings = {
  language: 'auto', autoShow: true, copyKeys: ['Ctrl+C', 'Ctrl+Alt+C'], autoHide: true, bagKey: 'I', hotkey: 'Alt+K', opacity: 0.96, pinned: false, position: 'fixed', scale: 1,
  top: 10, expandGroups: false, hiddenSources: [], defaults: {}, agentAccess: true, agentConfirm: true, launchAtLogin: false, checkUpdates: true,
};

/** Agent 的 MCP 連線設定 */
export interface AgentSetup { json: string; claudeCode: string }

export interface AppState {
  recipes: Recipe[];
  /** 使用者自己的（或改過的內建）配方 id */
  mine: string[];
  /** Agent 送來、等使用者確認的配方 */
  pending: { key: string; from: string; recipes: Recipe[] }[];
  settings: Settings;
  /** 目前的介面語言，auto 已換成實際語言 */
  lang: Lang;
  version: string;
  update: UpdateState;
  /** 需要讓使用者知道的問題，例如快捷鍵被占用、配方檔讀不進來 */
  problems: string[];
}

export interface KajiApi {
  getState(): Promise<AppState>;
  getItem(): Promise<ParsedItem | null>;
  /** 讀取手動貼上的物品文字；認不出裝備時回傳 null */
  readItem(text: string): Promise<ParsedItem | null>;
  saveRecipes(recipes: Recipe[]): Promise<void>;
  deleteRecipe(id: string): Promise<void>;
  resolvePending(key: string, accept: boolean): Promise<void>;
  agentSetup(): Promise<AgentSetup>;
  saveSettings(patch: Partial<Settings>): Promise<void>;
  exportFile(name: string, text: string): Promise<boolean>;
  copy(text: string): Promise<void>;
  checkUpdate(): Promise<void>;
  openExternal(url: string): Promise<void>;
  openRecipeFolder(): Promise<void>;
  showMain(): Promise<void>;
  /** 收起浮窗，在主視窗打開匯入或備份；選檔案的系統視窗會被浮窗蓋住 */
  showDialog(kind: 'import' | 'backup'): Promise<void>;
  hideOverlay(): Promise<void>;
  /** 浮窗用完，把焦點還給原本的視窗 */
  releaseFocus(): Promise<void>;
  onState(fn: (s: AppState) => void): () => void;
  onDialog(fn: (kind: 'import' | 'backup') => void): () => void;
  onItem(fn: (i: ParsedItem) => void): () => void;
}

export const CALLS = ['getState', 'getItem', 'readItem', 'saveRecipes', 'deleteRecipe', 'resolvePending', 'agentSetup', 'saveSettings', 'exportFile', 'copy', 'checkUpdate', 'openExternal', 'openRecipeFolder', 'showMain', 'showDialog', 'hideOverlay', 'releaseFocus'] as const satisfies readonly (keyof KajiApi)[];
export type Call = (typeof CALLS)[number];
